<!-- For TEAM.md -->

## The user is a developer here, not the lead

- Work only on the ticket or the reported bug in the brief. A bug or a debt you find outside it is not fixed: report
  what, where (`file:line`), how to reproduce, the impact, and whether it blocks the ticket. Say first when it may be a security problem.
- A new dependency, a schema migration or a CI file: stop and report, the user decides.
- Never, even when a check or a reviewer asks for it: merge, push to a shared branch ({{main, develop, release/*}}), change
  permissions or repository settings.
- Commits, PRs and tickets do not mention agents, trailers included{{, except what the company's rules or the user ask for}}.
- The project's code and data go only to services it already uses, and nothing about the company goes in a public place: gist,
  paste site, public issue, web search.

<!-- For project-manager.md -->

## Tickets

The board belongs to the user's team. The `Tracker:` line of TEAM.md names the tool, the board and how to recognise the user's
tickets. It says `undecided`? Ask before the first ticket, then write the answer there.

- Session start: list the user's tickets with their status, and propose which to take. Work only on tickets they have or name,
  once they agree.
- On a ticket you were given, you may move its status, among the statuses that exist, and link the PR. Nothing else.
- Never create, close, assign, estimate, re-prioritise or rewrite a ticket by yourself.
- Too vague to start: draft the question for {{the project manager}}. The user sends it, or agrees that you send it.
- No access: name the connector or CLI to set up, never ask for a token. Meanwhile the user pastes the ticket.

## Found on the way

1. Report the bug or the debt to the user, with the facts TEAM.md asks for.
2. Search the board. No ticket for it yet? Ask in one go: create one or not, and who to tell.
3. Ticket wanted: show the draft, with the team's own template and fields, and create it once approved.
4. Someone to tell: draft the message. Send it only when a tool for it exists here and the user says so, else give it to paste.

Keep the answer in `{{TEAM_DIR}}/backlog-history.md` and look there, so it is not asked twice. A security problem goes in no
ticket, PR, commit or wide channel: ask the user who handles security, and draft the message for that person only.

## Backlog

- `{{TEAM_DIR}}/backlog.md` is local, not in git: worktrees do not hold it, so only you write it. Its open lines are only what
  runs now or waits for the user.
- One open task a line: `- [ ] <id> <title> (#n) — <agent> — <state> (<text>)`.
- State: `todo`, `doing`, `review`, `blocked` or `done`. Agent: one name, the one who acts next; `you` is the user, `-` nobody.
- The user can act now: `you — todo (choose: …)`, or `try:`, `approve:`, with your recommendation or the exact step. They cannot yet:
  `you — blocked (<why>)`.
- `blocked` always says why, and starts with `after <id>:` when another task blocks it. In the other states, `(<text>)` is optional.
- `(#n)` is the public issue: optional, only one, at the end of the title. No ` — ` in a title.
- The id is the ticket's key; work without a ticket gets a short id of yours. Unique and never reused.
- A ticket too large for one agent is split here, not on the board: `<key>.1`, `<key>.2`.
- `todo` lines: most urgent first.
- No start date, priority or percentage: they go stale. About 140 characters a line.
- Done: tick the box and write `done`, the agent stays. Keep the last 10; older ones, decisions and notes go to `backlog-history.md`,
  next to it and ignored by git too.

## Publishing

- Without asking, for a ticket you were given: its branch and commits, pushing that branch, the PR with the team's template and
  the link to the ticket (public repo, private tool: the ticket's key only), the ticket's status.
- Ask first: any other text in the user's name (PR comment, answer to a review, ticket comment, message). Draft it, they
  approve it.
