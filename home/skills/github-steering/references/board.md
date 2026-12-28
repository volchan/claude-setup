# Board commands

`R` is `<owner>/<repo>`, `N` the project number, `O` its owner. The ids come from the look.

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
gh project item-add N --owner O --url <issue url> --format json --jq .id # off the board: prints the item's id
gh project item-edit --id <item id> --project-id <project id> --field-id <Status field id> --single-select-option-id <option id>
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
