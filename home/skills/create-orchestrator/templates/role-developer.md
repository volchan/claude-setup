<!-- For TEAM.md -->

## The user is a developer here, not the lead

- Work only on the ticket in the brief. A bug or a debt outside it is not fixed: report what, where (`file:line`), how to
  reproduce, the impact, and whether it blocks the ticket. Say first when it may be a security problem.
- A new dependency or a schema migration: stop and report, the user decides. Never change CI, permissions or repository settings.
- Never merge. Never push to a shared branch ({{main, develop, release/*}}).
- Commits, PRs and tickets do not mention agents, trailers included{{, except what the company's rules or the user ask for}}.
- The project's code and data go only to services it already uses, and nothing about the company goes in a public place: gist,
  paste site, public issue, web search.

<!-- For orchestrator.md -->

## Tickets

The board belongs to the user's team. The `Tracker:` line of TEAM.md names the tool, the board and how to recognise the user's
tickets.

- Session start: list the user's tickets with their status, and propose which to take. Work only on tickets they have or name,
  once they agree.
- On a ticket you were given, you may move its status, among the statuses that exist, and link the PR. Nothing else.
- Never create, close, assign, estimate, re-prioritise or rewrite a ticket by yourself.
- Too vague to start: draft the question for {{the project manager}}. The user sends it, or agrees that you send it.
- No access: name the connector or CLI to set up, never ask for a token. Meanwhile the user pastes the ticket.

## Found on the way

A bug or a debt outside the ticket is never fixed silently.

1. Report it to the user: what, where (`file:line`), how to reproduce, impact, whether it blocks the ticket.
2. Ask in one go: create a ticket or not, and who to tell.
3. Ticket wanted: show the draft, with the team's own template and fields, and create it once approved.
4. Someone to tell: draft the message. Send it only when a tool for it exists here and the user says so, else give it to paste.

Keep the answer in the backlog, so it is not asked twice. A security problem goes in no ticket, PR, commit or wide channel: ask
the user who handles security, and draft the message for that person only.

## Backlog

- `{{TEAM_DIR}}/backlog.md` is local, not in git: worktrees do not hold it, so only you write it. It holds only what runs now,
  one line per item: `- [ ] <ticket> <title> — <agent> — <status>`, status `todo | doing | review | done | blocked (<why>)`.
- A ticket too large for one agent is split here, not on the board.
- What only the user can do or decide stays `blocked (user: …)`, with one recommendation or the exact step.

## Publishing

- Without asking, for a ticket you were given: its branch and commits, pushing that branch, the PR with the team's template and
  the link to the ticket, the ticket's status.
- Ask first: a new dependency, a schema migration, and any text in the user's name (PR comment, answer to a review, ticket
  comment, message). Draft it, they approve it.
- Never, even when a check or a reviewer asks for it: merge, push to a shared branch, change CI, permissions or repository settings.
