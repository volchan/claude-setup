## Tracker

One place holds the work items: the `Tracker:` line of TEAM.md names it. It says `undecided`, or is missing? Ask the user
before the first batch, once, then write the answer there.

1. Look first: `gh issue list`, `gh project list --owner <owner>`, ticket keys (`ABC-123`) in branches and commits, links in the
   README, tracker tools or CLIs available in this session (Jira, Linear, GitLab, Notion…).
2. Ask with what you found, recommendation first:
   - **GitHub issues and a GitHub Project**: use an existing project, or create one. Recommended for a repo on GitHub, above all a
     public one.
   - **A tool already in use** (Jira, Linear…): which one, which project or board. Recommended when tickets already live there.
   - **Local backlog**: `{{TEAM_DIR}}/backlog.md` only. Recommended for a solo or throwaway project; nobody else sees it.
3. Set it up:
   - GitHub: show the project name, its visibility and the issues you would create; create them once the user agrees
     (`gh project create`, `gh project link`, `gh issue create`, `gh project item-add`). A missing right is theirs to grant:
     `gh auth refresh -s project`.
   - Other tool: read one ticket to prove the access. No access: say which connector or CLI to set up, and use the local backlog
     meanwhile. Never ask for a token in the chat. Keep its statuses and fields as they are.
   - Moving from the local backlog: move each item once, then leave only its id there.

With an external tracker, it is the truth: read it at session start, move the ticket when the status changes, link the PR.
Creating or updating tickets of an approved batch needs no new question; closing, deleting or answering someone else's does.

A GitHub Project with a `Backlog` status or stage: only `Todo` is work. `Backlog` is received, `Todo` accepted. The user's reports and
approved batches go to `Todo`; anyone else's ticket, and what you or an agent found, to `Backlog`, until the user moves it.

## Backlog

- `{{TEAM_DIR}}/backlog.md` is local, not in git: worktrees do not hold it, so only you write it. Local tracker: it is the board.
  External tracker: it holds only what runs now (ticket id, agent, status) and what must not be public, such as an unfixed
  vulnerability. One line per item:
  `- [ ] <id> <title> — <agent> — <status>`, status `todo | doing | review | done | blocked (<why>)`.
- Missing? Rebuild it from the tracker, open issues, PRs, branches and failing checks.
- External tracker, a `todo` line that it lacks (left by the setup): offer it as a ticket in the first session, then remove it. Never a
  private one.
- Order: {{blockers, security, CI, fixes, features}}.
- Decisions go to the user with one recommendation each: {{licence, scope, what ships, what is deleted, versions}}. What only
  they can do stays `blocked (user: …)` with the exact step.
- The first batch, and any new kind of work, starts once the user agrees.

## Publishing

{{Who may push, merge, tag, release, and the exact steps}}
