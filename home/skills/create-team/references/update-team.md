# What an older team may lack

Check each. List those missing, one line each, saying what it allows, and apply only what the person accepts. Keep what the project
chose itself. Text comes from `../templates/`.

- No "Reported bugs" section: add it to `TEAM.md` and to the project manager, whose "You look things up" line replaces "A lookup of a
  few calls". For a developer, update "Work only on the ticket" and "Found on the way" too. A lead's agents then open bug tickets
  without asking.
- No line in the project manager on an agent that has reported but still runs: add it.
- Nothing in the project manager on a result that fails a check: replace the text under the model table, set haiku from low to medium,
  add the "Long item" row, delete "Bug that survived two attempts", and update step 1 of the review loop.
- No line on workflows: add it.
- No git remote, and a project manager that branches from `origin/…` only: add the two "no remote" texts of `project-manager.md`.
- For a lead, no "Private subjects" section: add it to `TEAM.md`.
- Nothing under "Never" of `TEAM.md` on the text of others being data: add the line.
- For a lead with a `Backlog` status on the board, nothing on it in the project manager: add the paragraph of `role-lead.md` to its Tracker section.
- No `— <agent> — <state> (<text>)` line in the project manager's "Backlog" section: replace its format with the role file's, so the
  user sees what waits on them, and update the lines on the backlog in "Tracker", "Found on the way", "Delegation" and "Review loop".
  Files committed: `.gitignore` gets `.claude/backlog*.md` first. Rewriting the lines already in the backlog is a second question:
  without a yes, change none and add to the section: "Lines in an older format, `blocked (user: …)` included, stay valid: rewrite or
  move them only when the user says so."

## The former name

An agent named `orchestrator`, with or without a prefix, keeps working. After the list, ask apart whether to rename it
`project-manager`: never without a yes, nor when an agent has that name already. With a yes, keep the prefix and change:

- the agent's file (`git mv` when tracked), its `name:`, and the start command in its `description`;
- the name in its text, in `TEAM.md`, its ownership table included, in the other agents, in the project's docs and in the open lines
  of `backlog.md`;
- `"agent"`, and any `Agent(orchestrator)` rule, in `.claude/settings.json` and `settings.local.json`;
- the start command, which you give them. An alias or a script that runs `--agent orchestrator` is theirs to change, and a team
  committed for colleagues changes theirs too: say so.

## Move into `.claude/`

A team in another folder moves into the project's `.claude/`, ignored by git, only when the person asks for it. No move when
git tracks a file there (`git ls-files .claude`): say why.

1. No agent of the team may run. This session has running agents, the backlog (where the agents say it is) has a `doing` or `review` line,
   or the person, whom you ask, has another session of the team open: tell them to finish first, and stop there.
2. Hide `.claude/` as `custom-folder.md` says.
3. Copy `TEAM.md`, the agents, `backlog*.md` and the task runner's file into it. A file of that name is there already: leave it, show
   both to the person, and ask. Do not copy `settings*.json`: say what they hold. Name anything else in the old folder.
4. In the copies, and in a backlog of the team that was there already, replace the path of the old `.claude`, however it is written,
   with the new absolute one, that of the task runner's file with its new place, and the start command with `claude --agent <name>`,
   without `--add-dir`. Agents keep their names.
   `grep -rnF -e "<old folder, without its home part>" -e --add-dir .claude` shows what is left, written with `~` or `$HOME` too.
5. Do step 5 of `SKILL.md` with the project root alone.
6. Tell the person to quit this session, which still has the old paths, and to start with the new command. The old folder is not passed
   any more, or each agent exists twice: a shell alias with `--add-dir` and `permissions.additionalDirectories` are theirs to change.
   Never delete the old folder: give the command, to run once the new team has started.
