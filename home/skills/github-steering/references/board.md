# The board

`R` is `<owner>/<repo>`, `N` the project number, `O` its owner. The ids come from the look.

## Sync with the status of the issues

GitHub gives each issue a status of its own: Draft, Backlog, Todo, In progress, In review, Done, Not planned, Duplicate, and no other. A project can
keep its `Status` equal to it, by name, whatever the case, the spaces and the emoji. Who may write the issues of `R` then moves them on the
board, with no right on the board itself: agents need no board token.

Propose it for a new board, or one that exists, when `planning-statuses` answers, `O` owns `R` too, and each status for open work, `Backlog`
included once added, has its equal there. Otherwise it is not something missing: say which names (Blocked, Triage, Ready…) have none,
and keep the board as it is. The API does not show whether it is on already: `TEAM.md` says it, or ask before the question of part 2,
since each move of a card then changes its issue.

### What the question says

> The board follows the status of each issue. It is a public preview of GitHub, which can change. You turn it on with one click, when I
> ask you, and off the same way. From then on:
>
> - Moving a card changes its issue: to `Done` or `Not planned` closes it, from there to an open status opens it again.
> - Closing an issue sets `Done`, or its reason if the board has that status. Opening it again sets `Backlog`.
> - GitHub moves open issues by itself, and now their cards: from `Backlog` to `Todo` when someone is assigned, and from either to
>   `In progress` or `In review` when a pull request is linked. So both count as accepting a ticket.

- Say what was tried, on a public repository of a personal account: from the issue to the board, and a card moved by hand (the
  issue followed at once, the card stayed). The rest comes from GitHub's documentation: closing by a card, pull requests, a private
  repository or an organization are not tried.
- `R` public and the board private: anyone sees the status of an issue, so what the board says of these issues becomes public.
- No `In review` on the board: the card stays where it is, even in `Todo`, while the issue is in review.
- Pull requests on the board have no such status: the sync leaves their cards alone, and agents without a board token cannot move them.
- Name the issues whose two sides differ, from and to. Issues of `O`'s other repositories on the board: the sync counts for them too, and
  this skill does not align them. Where the two sides differ, the next change on one side sets the other. Say so.
- Name each open issue whose card is in `Done`, `Not planned` or `Duplicate`, and ask: close it, or which open status it takes.

### Make it, after the items

1. An open issue that had no status on the board, or was off it, takes there the status of the issue: `In Progress` for an `In review` that
   the board lacks, `Backlog` for a Draft or none.
2. Every open issue whose sides still differ: the board wins, so set the issue. Two exceptions: an `In review` that the board lacks
   stays, and a card in `Done`, `Not planned` or `Duplicate` would close its issue: do what the answer says of it, else leave both sides.
   A closed issue keeps its status, which holds its reason: with the sync on already, move its card only to the option of that status.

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
     issue is in `Backlog`; closing it sets `Done`, or `Not planned` with that reason, and setting one of these closes it.

     ```sh
     # Number, status and title of the open issues
     gh api --paginate 'repos/R/issues?state=open&per_page=100' --jq '.[]|select(.pull_request|not)|"\(.number)\t\(.status.name//"none")\t\(.title)"'
     # Another status, one that the board has. It prints the new one
     gh api -X PATCH repos/R/issues/<number> -f status="In progress" --jq .status.name
     ```
   - GitHub moves an issue out of `Backlog` when someone is assigned (`Todo`) or a pull request is linked, by `Closes #<number>` for
     example (`In progress` for a draft, else `In review`): do neither before it is accepted.
   ````

Not turned on: write nothing of this, and the board stays as before. The issues keep the status of step 2: say it in the report.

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
