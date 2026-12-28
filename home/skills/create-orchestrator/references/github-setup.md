# GitHub setup

`R` is `<owner>/<repo>`, `B` the default branch, `N` the project number, `O` its owner (a new one: the repository's).

## 1. Look

Reads only. Note what each command refuses (plan, scope, right). Parse stdout only: `2>&1` mixes `gh`'s hints into the JSON.

```sh
gh repo view R --json visibility,isEmpty,isInOrganization,defaultBranchRef,viewerSubscription
gh auth status                      # the board needs the scope "project"
# Board and planning
gh repo view R --json projectsV2    # the linked projects
gh project list --owner O
gh api graphql -f query='{repositoryOwner(login:"O"){... on ProjectV2Owner{projectV2(number:N){public
  views(first:30){nodes{name layout filter}} workflows(first:30){nodes{name enabled}}
  field(name:"Status"){... on ProjectV2SingleSelectField{id options{id name color description}}}
  milestone:field(name:"Milestone"){... on ProjectV2FieldCommon{databaseId}}}}}}'
gh project item-list N --owner O --limit 2000 --format json --jq '.items[]|[.id,.content.url,.status]|@tsv' # 2000 lines: raise it
gh issue list -R R --state all --limit 2000 --json url,state,author,issueType,labels
gh api "repos/R/milestones?state=all"
# Protection
gh api --paginate repos/R/collaborators --jq '.[]|select(.permissions.push)|.login'
gh api repos/R/rulesets              # then repos/R/rulesets/<id> for each
gh api repos/R/rules/branches/B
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
grep -rnE 'uses:' .github | grep -vE "@[0-9a-f]{40}|uses: *[\"']?(\./|docker://)" # not pinned
```

Statistics: a job may exist under any name. Search the scheduled jobs (`~/Library/LaunchAgents`, `crontab -l`,
`schtasks /query /v /fo csv`) and the scripts they run for `traffic/`.

## 2. Ask

Show the table, filled from the look, then ask, in the person's language.

> **Set up GitHub so that you can steer R?**
>
> | Group | Already there | Would add |
> |-------|---------------|-----------|
> | Board and planning | … | … |
> | Protection of `B` | … | … |
> | Security | … | … |
> | Statistics | … | … |
> | Private subjects | … | … |
>
> With the protection, you too change `B` only through a pull request with green checks. Agents act with your token: this lowers
> the risk without removing it, since that token can still edit the rule.
> Statistics adds a weekly job on this computer, which one command removes.
>
> - **All that is missing** (recommended)
> - **Choose the groups**
> - **Nothing**

- "Would add" names every change: the project, the status, how many items are added or moved, from and to which status, how many
  issues get a type, the checks to require, the CodeQL languages. A change that it does not name needs its own yes, and so does a
  version milestone where milestones are themes: an issue holds only one.
- Under the table, name what would break: each workflow or script that pushes to `B`, and its unpushed commits, which will need a
  pull request.
- Someone in `bypass_actors`: the first sentence becomes "<who> can still skip these rules, you and your agents included. I keep
  that unless you say otherwise."
- An organization's repository, or several people who can push: say that the settings apply to them all, and recommend **Choose the
  groups**, once those who decide with the person agree. Same for a project that other repositories use.
- Board and planning: only when tickets are on GitHub, or nowhere yet. Statistics: only a public repository with commits, or one
  they ask it for.
- Drop a row that does not apply or has nothing to add, and its sentences; no row left: no question, `done`. No checks to require:
  "with a pull request". Refused by the plan or the repository: "not available", with why.

## 3. Apply

- First save the present values of what will change, item statuses included, to `~/github-setup/<owner>-<repo>-<date>-<time>.json`.
- Only add or turn on. Never delete, turn off or loosen what is there.
- Read each setting back. A refusal: report its message, and go on with the rest.

### Board and planning

- Scope missing: the person runs `gh auth refresh -s project`, or skip the board.
- Project: the linked one, else the one named, or a new private one, linked to `R`.
- Status: `Backlog` (received) goes before `Todo` (accepted). A board with its own words for both: add nothing, and use its words
  below. Else send **every** option with its `id`, `name`, `color` and `description`: one sent without its `id` empties it on every
  item. Compare the statuses after, and set a lost one back.

```sh
gh api graphql -F query=@- <<'EOF'
mutation{updateProjectV2Field(input:{fieldId:"<field id>",singleSelectOptions:[
  {name:"Backlog",color:GRAY,description:"Received, not accepted yet"},
  {id:"<id>",name:"Todo",color:GREEN,description:"<as it was>"},
  <every other option, the same way>]}){projectV2Field{... on ProjectV2SingleSelectField{options{id name}}}}}
EOF
```

- Move only issues of `R` (`content.url`), never a pull request, a draft or another repository's item:
  - `Backlog` is new: `Todo` now means accepted. Open issues there whose author cannot push move to `Backlog`. The question counts the
    person's own too: they stay, unless the answer says which move. `Backlog` was there: none moves to it from `Todo`.
  - Closed, on the board with no status or one of open work: `Done`. Another final status (Released) stays.
  - Open, with no status or off the board: `Backlog`. `item-list` hides archived ones: `items(archivedStates:[ARCHIVED])`. They stay.
- Views, those whose name is not taken. The path takes the owner's **login**, not the numeric id of the docs (404); an
  organization: `orgs/<org>/projectsV2/N/views`.

  ```sh
  gh api users/<login>/projectsV2/N/views -f name=Now -f layout=board -f 'filter=status:Todo,"In Progress"'
  gh api users/<login>/projectsV2/N/views -f name=Triage -f layout=table -f filter=status:Backlog
  echo '{"name":"Release","layout":"table","filter":"is:open","group_by":[<databaseId of Milestone>]}' |
    gh api users/<login>/projectsV2/N/views --input -
  ```

- Milestone for the next version, named like the tags, unless an open one covers it.
- Open issues without a type: `gh issue edit <n> -R R --type Bug` for the label `bug`, `Feature` for `enhancement`, else `Task`.
  Add `type:` to the issue forms of `.github/ISSUE_TEMPLATE/`, without committing.

### Protection

- Nothing pushed yet (`isEmpty`): a rule would block the first push. Backlog item:
  `after the first push: /create-orchestrator GitHub setup`.
- A workflow or script pushes straight to `B`: leave the `pull_request` and check rules out, backlog item, unless the person says to go on.
- Required checks: only jobs that report on **every** pull request, forks included; a missing one blocks the merge for ever. That
  is, workflows run by `pull_request`, with no `paths`, `paths-ignore` or `branches` filter that can skip one, and by `merge_group`
  too if `B` has a merge queue. Their `integration_id` keeps a status posted with the person's token from counting.
  None seen yet: leave that rule out, backlog item.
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
  Correct what says otherwise there and in the orchestrator's "Publishing".

### Security

| Setting | Command | Care |
|---------|---------|------|
| Private vulnerability reporting | `gh api -X PUT repos/R/private-vulnerability-reporting` | Public repositories |
| Secret scanning and push protection | `gh api -X PATCH repos/R -f 'security_and_analysis[secret_scanning][status]=enabled' -f 'security_and_analysis[secret_scanning_push_protection][status]=enabled'` | Private: paid product |
| Dependabot alerts | `gh api -X PUT repos/R/vulnerability-alerts` | |
| Immutable releases | `gh api -X PUT repos/R/immutable-releases` | Freezes a published release's tag and files. A workflow uploads some after publishing: leave off, backlog item |
| Actions pinned by SHA | `gh api -X PUT repos/R/actions/permissions -F enabled=true -f allowed_actions=<present value> -F sha_pinning_required=true` | See below. Actions disabled: leave alone |
| CodeQL default setup | `gh api -X PATCH repos/R/code-scanning/default-setup -f state=configured` | See below |

- SHA pin: the `grep` of the look, on an up-to-date `B`, may print only reusable workflows (`…/.github/workflows/…`). Read also the
  `action.yml` of each third-party action at its SHA: it may call another by tag. Anything unpinned: leave off, backlog item.
- CodeQL: public, or paid. Leave it when a workflow uses `github/codeql-action` (it would replace it), without a supported
  language, or when GitHub's own actions are not allowed (`local_only`, or `selected` without `github_owned_allowed`). The setup
  fails on a language that cannot be built: send the others, `-f 'languages[]=<language>'`.

### Statistics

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

### Private subjects

No setting: add the "Private subjects" section of `../templates/TEAM.md` to `TEAM.md`.

## 4. Only the person can do these

List in the report those not done, with the link:

- `https://github.com/R`, Watch > All Activity: without it, nobody is told of a reported vulnerability (`viewerSubscription` is
  then `SUBSCRIBED`).
- `https://github.com/settings/emails`: "Keep my email addresses private" and "Block command line pushes that expose my email".
- `https://github.com/users/<login>/projects/N/workflows` (`orgs/<org>/…`): first set "Item added to project" to `Backlog`, then
  turn on "Auto-add to project" for this repository, `is:issue is:open`, and "Item closed" if it is off.

## 5. Write down

No `TEAM.md`: write nothing in a team or a backlog, the report holds it all.

- Under `- Tracker:` in `TEAM.md`: `- GitHub setup: done <date>`, `partly: <what is left>` or `declined`. What only the person can
  do does not count.
- New repository or project: fill its URL on the `Source of truth` and `Tracker:` lines; its name only, for a private project in a
  public repository.
- Board set up, and the orchestrator lacks the `Backlog` rule: add it from the Tracker section of `../templates/role-lead.md`.
