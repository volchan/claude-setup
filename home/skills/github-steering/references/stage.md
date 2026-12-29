# A new board with its columns from an issue field

`Stage` (Backlog, Todo, In Progress, Done) is a field of the person's **account**, and its value is on the issue. Who may write the issues
of `R` moves them on the board, without any right on the board itself: agents then need no board token.

Tried with a real token, on a private repository of a personal account, all but the views and a change of visibility. A public one:
from GitHub's documentation.

Use it for a new board when the person's own account owns `R` and the board. A board that has `Stage` already: only what is missing
below. Keep `Status` for any other board that exists, for an organization (not tried), when the person refuses the field, and when their
account has another `Stage`, with other options. Look:

```sh
gh api graphql -f query='{repository(owner:"O",name:"<repo>"){issueFields(first:50){nodes{
  ... on IssueFieldSingleSelect{id fullDatabaseId name visibility options{name}}}}}}'
```

## What the question must say

Before the yes, in the table and under it:

> The columns of the board come from a new field of your **account**, `Stage`. GitHub will offer it on the issues of **all** your
> repositories, not only this one. It gets no value outside this one. To create it, `gh` needs the right `user`: you add it before, and
> remove it after. If you refuse, the board uses its own `Status`, which only a token for all your boards can change.

- Visibility: `all` when `R` or the board is public. With `restricted`, visitors do not see the stage, and GitHub hides the field from a
  public project. Else `restricted`. `R` public: say that anyone then sees the stage of its issues.
- `Stage` is there with these four options: use it, create nothing, and say so instead. If it is `RESTRICTED` and has to be
  `all`, name that change: visitors then see it on the issues of all their public repositories.

## Make it

1. A field to create or change, and `gh auth status` lacks the scope `user`: the person runs `gh auth refresh -h github.com -s user`.
2. The field. Keep `id`, a number, and `node_id`. One already there: `fullDatabaseId` and `id` of the look.

   ```sh
   gh api -H 'X-GitHub-Api-Version: 2026-03-10' user/issue-fields --input - --jq '{id,node_id,visibility}' <<'EOF'
   {"name": "Stage", "data_type": "single_select", "visibility": "<restricted or all>", "options": [
     {"name": "Backlog", "description": "Received, not accepted yet", "color": "gray", "priority": 1},
     {"name": "Todo", "description": "Accepted", "color": "blue", "priority": 2},
     {"name": "In Progress", "color": "yellow", "priority": 3}, {"name": "Done", "color": "green", "priority": 4}]}
   EOF
   ```

   Refused because the name is taken: a field of another kind, which the look does not name, has it. Change nothing there, say it, and
   ask whether to go on with `Status`.

   One already there, to be seen by all, with the same `-H`: `gh api -X PATCH … user/issue-fields/<id> -f visibility=all`.
3. The project, linked to `R`, then the field in it. Keep `databaseId`, for the views.

   ```sh
   gh api graphql -f query='mutation{createProjectV2IssueField(input:{projectId:"<project id>",issueFieldId:"<node_id>"}){
     projectV2Field{... on ProjectV2SingleSelectField{databaseId}}}}'
   ```
4. The open issues: on the board with `gh project item-add` (`board.md`), then `Backlog` with the command below for those without a
   stage. One that has a stage keeps it.
5. The views `Now` and `Triage`, then `Release` as in `board.md`. A stage missing counts as `Backlog`, so `Triage` excludes the others.
   Read `vertical_group_by` back. Refused, or empty: the person makes the view, layout Board, then in its menu "Column by", `Stage`.

   ```sh
   gh api users/<login>/projectsV2/N/views --input - <<'EOF'
   {"name": "Now", "layout": "board", "filter": "is:open stage:Todo,\"In Progress\"", "vertical_group_by": [<databaseId>]}
   EOF
   gh api users/<login>/projectsV2/N/views -f name=Triage -f layout=table -f 'filter=is:issue is:open -stage:Todo,"In Progress",Done'
   ```
6. Step 1 added `user`: the person runs `gh auth refresh -h github.com -r user`. Leave `project`, which they may have had before.

## Only the person can do it, and the board needs it

`https://github.com/users/<login>/projects/N/workflows`: turn on "Auto-add to project" for `R`, `is:issue is:open`. Without it, a ticket
that an agent creates never reaches the board. GitHub Free allows one repository per project. The other workflows only set or
follow `Status`, which stays in the project, unused: leave them.

## Write under `- Tracker:` in `TEAM.md`

Filled in. No `TEAM.md`: in the report.

````markdown
- Board: its columns come from the issue field `Stage`, set on the issue. GitHub never sets it by itself:
  - No stage: received, not accepted, the same as `Backlog`. Who creates an issue sets one.
  - Closing an issue, by hand or by merging its pull request, does not move it: then set `Done`. Opened again: set its stage again.
  - Pull requests have no stage.

  ```sh
  # Number, stage and title. Once in a session with state=closed, without --paginate: set Done on those that lack it
  gh api -H 'X-GitHub-Api-Version: 2026-03-10' --paginate 'repos/R/issues?state=open&per_page=100' --jq '.[]|select(.pull_request|not)|
    "\(.number)\t\([.issue_field_values[]?|select(.issue_field_id==<id>)|.single_select_option.name][0]//"none")\t\(.title)"'
  # Backlog, Todo, In Progress or Done
  echo '{"issue_field_values":[{"field_id":<id>,"value":"<stage>"}]}' |
    gh api -H 'X-GitHub-Api-Version: 2026-03-10' repos/R/issues/<number>/issue-field-values --input -
  ```
````

Report too: deleting the field, in the settings of the account under "Issue fields", removes its values from every issue.
