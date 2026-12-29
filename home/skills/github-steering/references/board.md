# The board

`R` is `<owner>/<repo>`, `N` the project number, `O` its owner. The ids come from the look.

## Sync with the status of the issues

GitHub gives each issue a status of its own: Draft, Backlog, Todo, In progress, In review, Done, Not planned, Duplicate, and no other. A project can
keep its `Status` equal to it, by name, whatever the case, the spaces and the emoji. Who may write the issues of `R` then moves them on the
board, with no right on the board itself: agents need no board token.

Propose it for a new board, or one that exists, when `planning-statuses` answers, `O` owns `R` too, and each status for open work, `Backlog`
included once added, has its equal there. Otherwise it is not something missing: say which names (Blocked, Triage, Ready…) have none,
and keep the board as it is. The API does not show whether it is on already: `TEAM.md` says it, or ask.

### What the question says

> The board follows the status of each issue. It is a public preview of GitHub, which can change. You turn it on with one click, when I
> ask you. From then on:
>
> - Moving a card changes its issue: to `Done` closes it, out of `Done` opens it again.
> - Closing an issue sets `Done`, or its reason if the board has that status. Opening it again sets `Backlog`.
> - GitHub moves open issues forward by itself: from `Backlog` to `Todo` when someone is assigned, then on with a linked pull request.

- Say what was tried: on a public repository of a personal account, from the issue to the board. The moves by hand come from the
  documentation. A private repository or an organization: not tried.
- Name the issues whose two sides differ, from and to. Items of other repositories on the board: the sync counts for them too, and this
  skill does not align them. Say so.

### Make it, after the items

1. An open issue that had no status on the board, or was off it, takes there the status of the issue: `In Progress` for an `In review` that
   the board lacks, `Backlog` for a Draft or none.
2. Every open issue whose sides still differ: the board wins, so set the issue. Two exceptions: an `In review` that the board lacks
   stays, and one in `Done` on the board would be closed: the question asks about it. A closed issue keeps its status, which holds its reason: with the sync on
   already, do not move it on the board.

   ```sh
   gh api -X PATCH repos/R/issues/<number> -f status="In progress" --jq .status.name # another answer: it was not set
   ```
3. The person turns it on: `https://github.com/users/<login>/projects/N/workflows` (`orgs/<org>/…`), under "Statuses", "Sync with issue
   status". Wait for their answer. Items do not move at that moment, only at the next change, hence step 2.
4. In the same page, part 4 of the skill: without "Auto-add to project", a ticket that an agent creates never reaches the board, and without
   "Item added to project", it has no status there.
5. Once it is on, write this under `- Tracker:` in `TEAM.md`, filled in, in the place of any line on `gh-board`. No `TEAM.md`: in the report.

   ````markdown
   - A ticket's state is the status of the issue, which the board follows. Set it on the issue, never on the board. A new or reopened
     issue is in `Backlog`; closing it sets `Done`, or `Not planned` with that reason.

     ```sh
     # Number, status and title of the open issues
     gh api --paginate 'repos/R/issues?state=open&per_page=100' --jq '.[]|select(.pull_request|not)|"\(.number)\t\(.status.name//"none")\t\(.title)"'
     # Another status, one that the board has. It prints the new one
     gh api -X PATCH repos/R/issues/<number> -f status="In progress" --jq .status.name
     ```
   ````

Not turned on: write nothing of this, and the board stays as before.

## Status

The new `Backlog` option gets its id in this answer and nowhere earlier: keep it.

```sh
gh api graphql -F query=@- <<'EOF'
mutation{updateProjectV2Field(input:{fieldId:"<field id>",singleSelectOptions:[
  {name:"Backlog",color:GRAY,description:"Received, not accepted yet"},
  {id:"<id>",name:"Todo",color:<as it was>,description:"<as it was>"},
  <every other option, the same way>]}){projectV2Field{... on ProjectV2SingleSelectField{options{id name}}}}}
EOF
```

## Items

```sh
gh project item-add N --owner O --url '<issue url>' --format json --jq .id # off the board: prints the item's id
gh project item-edit --id '<item id>' --project-id '<project id>' --field-id '<Status field id>' --single-select-option-id '<option id>'
```

## Views

The path takes the owner's **login**, not the numeric id of the docs (404); an organization: `orgs/<org>/projectsV2/N/views`.
`Now` shows every open status of the board but `Backlog` (in review, blocked…), each spelled as on the board.

```sh
gh api users/<login>/projectsV2/N/views -f name=Now -f layout=board -f 'filter=status:Todo,"In Progress",<the others>'
gh api users/<login>/projectsV2/N/views -f name=Triage -f layout=table -f filter=status:Backlog
echo '{"name":"Release","layout":"table","filter":"is:open","group_by":[<databaseId of Milestone>]}' |
  gh api users/<login>/projectsV2/N/views --input -
```
