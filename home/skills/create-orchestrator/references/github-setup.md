# GitHub setup

For a lead with admin rights. `R` is `<owner>/<repo>`, `B` the default branch, `N` the project number, `O` the project's owner (the
repository's, for a new one).

## 1. Look

Reads only. Note what is there and what each command refuses (plan, scope, right).

```sh
gh repo view R --json visibility,isEmpty,isInOrganization,defaultBranchRef,viewerSubscription
gh api repos/R/collaborators --jq '[.[]|select(.permissions.push)]|length'
gh auth status                      # the board needs the scope "project"
# Board and planning
gh repo view R --json projectsV2    # the linked projects
gh project list --owner O
gh api graphql -f query='{repositoryOwner(login:"O"){... on ProjectV2Owner{projectV2(number:N){public
  views(first:30){nodes{name layout filter}} workflows(first:30){nodes{name enabled}}
  field(name:"Status"){... on ProjectV2SingleSelectField{id options{id name color description}}}
  milestone:field(name:"Milestone"){... on ProjectV2FieldCommon{databaseId}}}}}}'
gh api "repos/R/milestones?state=all"
gh api graphql -f query='{repository(owner:"<owner>",name:"<repo>"){issueTypes(first:20){nodes{name}}}}'
# Protection
gh api repos/R/rulesets             # then repos/R/rulesets/<id> for each
gh api repos/R/rules/branches/B     # what applies to B today
gh api repos/R/branches/B/protection # classic protection, 404 when none
# Security
gh api repos/R --jq .security_and_analysis
gh api repos/R/private-vulnerability-reporting
gh api -i repos/R/vulnerability-alerts # 204 on, 404 off
gh api repos/R/immutable-releases      # 404 off
gh api repos/R/actions/permissions
gh api repos/R/code-scanning/default-setup
# Statistics
ls ~/github-traffic/<owner>-<repo>  # there: the job exists on this computer
```

## 2. Ask

Show the table, filled from the look, then ask. Words in the person's language.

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

- "Would add" names every change: the project to use or create, the new status, the number of issues that get a type, the checks to
  require. A change that it does not name needs its own yes.
- An organization's repository, or several people who can push: say that the settings apply to them all, and recommend **Choose the
  groups**, once those who decide with the person agree. Same for a project that other repositories use.
- Board and planning: only when the tracker is GitHub. Statistics: only a public repository with commits, or one they ask it for.
- Drop a row that does not apply, and the sentences about it. No checks to require: say "with a pull request", not "green checks".
- What the plan or the repository refuses is written "not available", with the reason.
- Nothing missing: no question, `done`.

## 3. Apply

- Before the first change, save the present values of what will change to `.claude/github-before-<date>.json` in the team's
  folder. Team committed: add `.claude/github-before*` to `.gitignore`.
- Only add or turn on. Never delete, turn off or loosen what is there.
- Read each setting back with the commands of step 1. A refusal: keep its message for the report, and go on with the rest.

### Board and planning

- Scope missing: the person runs `gh auth refresh -s project`. Not now: skip the board.
- Project: the one linked to the repository; else the one named in the question, or `gh project create --owner O --title <name>` (private),
  then `gh project link N --owner O --repo R`.
- Status: `Backlog` (received) goes before `Todo` (accepted). A board with its own words for both: add nothing, and use its words
  in the rule and the views. Else save the items' statuses, then send **every** option of the field with its `id`, `name`, `color`
  and `description`, `Backlog` inserted: an option sent without its `id` empties it on every item. Compare the statuses after, and
  set a lost one back with `gh project item-edit`. An apostrophe in a description: put the query in a file,
  `gh api graphql -F query=@- < <file>`.

  ```sh
  gh project item-list N --owner O --limit 2000 --format json --jq '.items[]|[.id,.status]|@tsv'
  gh api graphql -f query='mutation{updateProjectV2Field(input:{fieldId:"<field id>",singleSelectOptions:[
    {name:"Backlog",color:GRAY,description:"Received, not accepted yet"},
    {id:"<id>",name:"Todo",color:GREEN,description:"<as it was>"},
    <every other option, the same way>]}){projectV2Field{... on ProjectV2SingleSelectField{options{id name}}}}}'
  ```

- Views, those whose name is not taken. The path takes the owner's **login** (the numeric id of the docs answers 404); an
  organization: `orgs/<org>/projectsV2/N/views`.

  ```sh
  gh api -X POST users/<login>/projectsV2/N/views -f name=Now -f layout=board -f 'filter=status:Todo,"In Progress"'
  gh api -X POST users/<login>/projectsV2/N/views -f name=Triage -f layout=table -f filter=status:Backlog
  echo '{"name":"Release","layout":"table","filter":"is:open","group_by":[<databaseId of Milestone>]}' |
    gh api -X POST users/<login>/projectsV2/N/views --input -
  ```

- Milestone for the next version, named like the tags, unless an open one covers it: `gh api repos/R/milestones -f title=<version>`.
- Issue types (Bug, Feature, Task): use those that exist. Open issues without one, labelled `bug` or `enhancement`:
  `gh issue edit <n> -R R --type Bug` or `--type Feature`. Add `type: Bug` or `type: Feature` to the issue forms of
  `.github/ISSUE_TEMPLATE/`: a file change, not committed now, like the team's files.

### Protection

- Nothing pushed yet (`isEmpty`): a rule now would block the first push. Backlog item:
  `after the first push: /create-orchestrator GitHub setup`.
- Commits of `B` not pushed (`git log origin/B..B`): say that they will need a pull request, unless the person pushes them first.
- A workflow or script that pushes straight to `B` (release, changelog bot) will be refused. Search for `git push`, and say which
  before writing the rule.
- Required checks: only jobs that report on **every** pull request, forks included; one that does not report blocks the merge for
  ever. So: workflows run by `pull_request`, without a `paths`, `paths-ignore` or `branches` filter that can skip one, and by
  `merge_group` too if `B` has a merge queue. Take names and source from the last merged PR:

  ```sh
  gh pr list -R R --base B --state merged --limit 1 --json headRefOid --jq '.[0].headRefOid'
  gh api "repos/R/commits/<sha>/check-runs?per_page=100" --jq '.check_runs[]|{context:.name,integration_id:.app.id}'
  ```

  `integration_id` keeps a status posted with the person's token from counting. No CI, or no check seen yet: no
  `required_status_checks` rule, and a backlog item.
- An active ruleset of the repository targets `B` alone: add the missing rules and checks to it, and leave the others as they are.
  `gh api -X PUT repos/R/rulesets/<id> --input <file>`, the file holding `name`, `target`, `enforcement`, `conditions`,
  `bypass_actors` and `rules`, whole, as read: an array sent replaces the old one.
- Its `bypass_actors` stay. The question names them, since whoever is there, the user included, escapes the rules; remove one only
  if the answer says so.
- Else create one, without bypass: `gh api -X POST repos/R/rulesets --input <file>`. Other rulesets and classic protection stay:
  they add up.

  ```json
  {"name": "default branch", "target": "branch", "enforcement": "active", "bypass_actors": [],
   "conditions": {"ref_name": {"include": ["~DEFAULT_BRANCH"], "exclude": []}},
   "rules": [
     {"type": "deletion"},
     {"type": "non_fast_forward"},
     {"type": "pull_request", "parameters": {"required_approving_review_count": 0, "dismiss_stale_reviews_on_push": false,
       "require_code_owner_review": false, "require_last_push_approval": false, "required_review_thread_resolution": false}},
     {"type": "required_status_checks", "parameters": {"strict_required_status_checks_policy": false,
       "required_status_checks": [{"context": "<name>", "integration_id": <app id>}]}}
   ]}
  ```

- Write in the Git section of `TEAM.md` that `B` takes changes only through a pull request, the user's too, that no agent edits the
  rule, and that renaming a required job blocks every merge until the user changes it. Correct what says otherwise there and in the
  orchestrator's "Publishing".

### Security

| Setting | Command | Care |
|---------|---------|------|
| Private vulnerability reporting | `gh api -X PUT repos/R/private-vulnerability-reporting` | Public repositories |
| Secret scanning and push protection | `gh api -X PATCH repos/R -f 'security_and_analysis[secret_scanning][status]=enabled' -f 'security_and_analysis[secret_scanning_push_protection][status]=enabled'` | Private: paid product |
| Dependabot alerts | `gh api -X PUT repos/R/vulnerability-alerts` | |
| Immutable releases | `gh api -X PUT repos/R/immutable-releases` | A published release's tag and files are frozen. A workflow that uploads files after publishing breaks: leave off, backlog item |
| Actions pinned by SHA | `gh api -X PUT repos/R/actions/permissions -F enabled=true -f allowed_actions=<present value> -F sha_pinning_required=true` | See below. Actions disabled: leave alone |
| CodeQL default setup | `gh api -X PATCH repos/R/code-scanning/default-setup -f state=configured` | Public, or paid. Not when a workflow uses `github/codeql-action` (it would replace it), nor without a supported language |

Before enforcing the SHA pin, or CI breaks, this prints nothing on an up-to-date `B`:

```sh
grep -rnE 'uses:' .github | grep -vE "@[0-9a-f]{40}|uses: *[\"']?(\./|docker://)"
```

Reusable workflows may keep a tag. A pinned composite action that calls another by tag breaks too: read the `action.yml` of each
third-party action at its SHA. Anything unpinned: do not enforce, add a backlog item to pin it.

### Statistics

GitHub keeps the Traffic numbers 14 days. A weekly job on this computer appends them to files outside any repository, in
`~/github-traffic/<owner>-<repo>/`: `<folder>` below, written as an absolute path. Put these lines in `save.sh` there, with the
full path of `gh` that `command -v gh` or `where gh` prints, since a scheduler has a short `PATH`. Windows: `save.cmd`, whose first
line is `cd /d "<folder>" || exit /b 1`.

```sh
cd "<folder>" || exit 1
"<gh>" api repos/R/traffic/views --jq ".views[]" >> views.jsonl 2>> errors.log
"<gh>" api repos/R/traffic/clones --jq ".clones[]" >> clones.jsonl 2>> errors.log
```

A day appears in several runs: its last line counts.

| System | Schedule it, weekly | Run now | Remove |
|--------|---------------------|---------|--------|
| macOS | LaunchAgent `~/Library/LaunchAgents/github-traffic.<owner>-<repo>.plist` running `/bin/sh <folder>/save.sh`, with `StartCalendarInterval`, then `launchctl bootstrap gui/$(id -u) <plist>`. Not cron: it cannot read the keychain | `launchctl kickstart gui/$(id -u)/github-traffic.<owner>-<repo>` | `launchctl bootout gui/$(id -u)/github-traffic.<owner>-<repo>`, delete the plist |
| Linux | Add `0 12 * * 1 sh "<folder>/save.sh"` to the lines of `crontab -l` | `env -i HOME="$HOME" sh "<folder>/save.sh"` | Delete that line with `crontab -e` |
| Windows | `schtasks /create /tn github-traffic-<owner>-<repo> /sc weekly /d MON /st 12:00 /tr "\"<folder>\save.cmd\""` | `schtasks /run /tn github-traffic-<owner>-<repo>` | `schtasks /delete /tn github-traffic-<owner>-<repo> /f` |

In Git Bash, prefix `schtasks` with `MSYS_NO_PATHCONV=1`. Run it once through "Run now": `views.jsonl` exists and `errors.log`
is empty. Otherwise remove the job, and report the error. Write the "Remove" command as a comment in the script, and give it in
the report.

### Private subjects

No setting: the "Private subjects" section of `templates/TEAM.md`, added to `TEAM.md`.

## 4. Only the person can do these

List in the report those not done, with the link:

- Watch the repository, or nobody is told of a reported vulnerability: `https://github.com/R`, Watch > All Activity
  (`viewerSubscription` is then `SUBSCRIBED`).
- Keep the e-mail address out of commits: `https://github.com/settings/emails`, "Keep my email addresses private" and "Block
  command line pushes that expose my email".
- Board, at `https://github.com/users/<login>/projects/N/workflows` (`orgs/<org>/…`): first set "Item added to project" to
  `Backlog`, then turn on "Auto-add to project" for this repository, `is:issue is:open`. It adds only what is created or updated
  afterwards.

## 5. Write down

- Under `- Tracker:` in `TEAM.md`: `- GitHub setup: done <date>`, `partly: <what is left>` or `declined`. What only the person can
  do does not count.
- New repository or project: put its URL on the `Source of truth` and `Tracker:` lines. A private project in a public repository: its
  name only.
- Board set up, and the orchestrator lacks the `Backlog` rule: add it from the Tracker section of `templates/role-lead.md`.
