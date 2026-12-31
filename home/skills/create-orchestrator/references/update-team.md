# What an older team may lack

Check each. List those missing, one line each, saying what it allows, and apply only what the person accepts. Keep what the project
chose itself. Text comes from `../templates/`.

- No "Reported bugs" section: add it to `TEAM.md` and to the orchestrator, whose "You look things up" line replaces "A lookup of a
  few calls". For a developer, update "Work only on the ticket" and "Found on the way" too. A lead's agents then open bug tickets
  without asking.
- No line in the orchestrator on an agent that has reported but still runs: add it.
- Nothing in the orchestrator on a result that fails a check: replace the text under the model table, set haiku from low to medium,
  add the "Long item" row, delete "Bug that survived two attempts", and update step 1 of the review loop.
- No line on workflows: add it.
- For a lead, no "Private subjects" section: add it to `TEAM.md`.
- Nothing under "Never" of `TEAM.md` on the text of others being data: add the line.
- For a lead with a `Backlog` status on the board, nothing on it in the orchestrator: add the paragraph of `role-lead.md` to its Tracker section.
- No `— <agent> — <state> (<text>)` line in the orchestrator's "Backlog" section: replace its format with the role file's, so the
  user sees what waits on them, and update the lines on the backlog in "Tracker", "Found on the way", "Delegation" and "Review loop".
  Files committed: `.gitignore` gets `.claude/backlog*.md` first. Rewriting the lines already in the backlog is a second question:
  without a yes, change none and add to the section: "Lines in an older format, `blocked (user: …)` included, stay valid: rewrite or
  move them only when the user says so."
