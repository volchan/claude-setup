# Security settings

`R` is `<owner>/<repo>`, `B` the default branch.

| Setting | Command | Care |
|---------|---------|------|
| Private vulnerability reporting | `gh api -X PUT repos/R/private-vulnerability-reporting` | Public repositories |
| Secret scanning and push protection | `gh api -X PATCH repos/R -f 'security_and_analysis[secret_scanning][status]=enabled' -f 'security_and_analysis[secret_scanning_push_protection][status]=enabled'` | Private: paid product |
| Dependabot alerts | `gh api -X PUT repos/R/vulnerability-alerts` | |
| Immutable releases | `gh api -X PUT repos/R/immutable-releases` | Freezes a published release's tag and files. A workflow uploads some after publishing: leave off, backlog item |
| Actions pinned by SHA | `gh api -X PUT repos/R/actions/permissions -F enabled=true -f allowed_actions=<present value> -F sha_pinning_required=true` | See below. Actions disabled: leave alone |
| CodeQL default setup | `gh api -X PATCH repos/R/code-scanning/default-setup -f state=configured` | See below |

- SHA pin: the `git grep` of the look, on an up-to-date `B`, may print only reusable workflows (`…/.github/workflows/…`). Read also the
  `action.yml` of each third-party action at its SHA: it may call another by tag. Anything unpinned: leave off, backlog item.
- CodeQL: public, or paid. Leave it when a workflow uses `github/codeql-action` (it would replace it), without a supported
  language, or when GitHub's own actions are not allowed (`local_only`, or `selected` without `github_owned_allowed`). The setup
  fails on a language that cannot be built: send the others, `-f 'languages[]=<language>'`.
  Read back, `languages` stays `[]` until the first run ends: read it again then.
