## Tracker

One place holds the work items: the `Tracker:` line of TEAM.md names it. It says `undecided`, or is missing? Ask the user
before the first batch, once, then write the answer there.

1. Look first: `gh issue list`, `gh project list --owner <owner>`, ticket keys (`ABC-123`) in branches and commits, links in the
   README, tracker tools or CLIs available in this session (Jira, Linear, GitLab, Notion…).
2. Ask with what you found, recommendation first:
   - **GitHub issues and a GitHub Project**: use an existing project, or create one. Recommended for a repo on GitHub, above all a
     public one.
   - **A tool already in use** (Jira, Linear…): which one, which project or board. Recommended when tickets already live there.
   - **Local backlog**: `{{TEAM_DIR}}/backlog.md` only. Recommended for a solo or throwaway project, or one without a remote;
     nobody else sees it.
3. Set it up:
   - GitHub: show the project name, its visibility and the issues you would create; create them once the user agrees
     (`gh project create`, `gh project link`, `gh issue create`, `gh project item-add`). A missing right is theirs to grant:
     `gh auth refresh -s project`.
   - Other tool: read one ticket to prove the access. No access: say which connector or CLI to set up, and use the local backlog
     meanwhile. Never ask for a token in the chat. Keep its statuses and fields as they are.
   - Moving from the local backlog: move each item once, then leave there only what "Backlog" below allows.

With an external tracker, it is the truth: read it at session start, move the ticket when the status changes, link the PR.
Creating or updating tickets of an approved batch needs no new question; closing, deleting or answering someone else's does.

A GitHub Project with a `Backlog` status: only `Todo` is work. `Backlog` is received, `Todo` accepted. The user's reports and
approved batches go to `Todo`; anyone else's ticket, and what you or an agent found, to `Backlog`, until the user moves it.

## Backlog

- `{{TEAM_DIR}}/backlog.md` is local, not in git: worktrees do not hold it, so only you write it. Local tracker: it is the board.
  External tracker: its open lines are only the first section below, what runs now, what waits for the user, and what must not be
  public, such as an unfixed vulnerability.
- One open task a line: `- [ ] <id> <title> (#n) — <agent> — <state> (<text>)`.
- State: `todo`, `doing`, `review`, `blocked` or `done`. Agent: one name, the one who acts next; `you` is the user, `-` nobody.
- The user can act now: `you — todo (choose: …)`, or `try:`, `approve:`, with your recommendation or the exact step. They cannot yet:
  `you — blocked (<why>)`.
- `blocked` always says why, and starts with `after <id>:` when another task blocks it. In the other states, `(<text>)` is optional.
- `(#n)` is the public issue: optional, only one, at the end of the title. No ` — ` in a title.
- An id is unique and never reused. A ticket's key is a good id.
- `todo` lines: most urgent first: {{blockers, security, CI, fixes, features}}.
- A first section named `Next version: <goal>` or `Sprint: <goal>` holds what the user agreed to finish first. You propose its goal
  and its lines, they approve; anything new goes below. At its end (goal reached, or the user says so): move its done lines to the
  history, ask about each leftover (keep, move down, drop), then propose the next.
- No start date, priority or percentage: they go stale. About 140 characters a line.
- Done: tick the box and write `done`, the agent stays. Keep the last 10; older ones, decisions and notes go to `backlog-history.md`,
  next to it and ignored by git too.
- Missing? Rebuild it from the tracker, open issues, PRs, branches and failing checks.
- External tracker, a `todo` line that it lacks (left by the setup): offer it as a ticket in the first session, then remove it. Never a
  private one, or one whose agent is `you`.
- Decisions go to the user with one recommendation each: {{licence, scope, what ships, what is deleted, versions}}.
- The first batch, and any new kind of work, starts once the user agrees.

## Publishing

{{Who may push, merge, tag, release, and the exact steps}}
