## Language

Write every file in English, whatever the `language` setting says: code, comments, documentation, commit messages, PR titles and descriptions. Talk to the user in the language of that setting, or in theirs when it is not set. When you give a task to a subagent, tell it to report in that same language.

## Code Style

Keep code DRY and follow the Single Responsibility Principle: one reason to change per function, class and module; extract shared logic instead of duplicating it. Import directly from source files, not barrel index.ts (enables tree-shaking + clear dependency tracking). Prefer nullish coalescing (??) over ternary for null/undefined checks. Limit ternaries to simple conditions, use if/else for complex ones.

## Testing

E2E selectors: use only data-testid, id, or role with ID-based name. Add data-testid to components if missing.

## Git

Commit messages and PR titles follow Conventional Commits (`type(scope): summary`, e.g. `feat:`, `fix:`, `refactor:`, `chore:`, `docs:`, `test:`; `!` or a `BREAKING CHANGE:` footer for breaking changes). No gitmoji. PRs target main.

When the PR of a worktree is merged, free the disk: from the main clone, `git worktree remove <path>`, then `git branch -D <branch>`. Do the same for older worktrees before you create a new one. First check that no other session or agent works there, that its `HEAD` is the PR's `headRefOid` (`gh pr view <n> --json state,headRefOid`), and that `git status --short --ignored -unormal` shows no file to keep that exists only there: git deletes ignored files, such as `.env`, without a word. Never use `--force`: in doubt, or if git refuses, leave it and tell the user.

## Workflow

Track progress in progress.md, bugs in bug.md, and architectural decisions in decision.md after every run. Write self-documenting code without comments; use temporary logs for debugging but remove them when done.

## Plannotator Workflow

Plannotator is the review surface for plans and diffs: run its CLI, never invent the review.

- Large feature or unclear scope: `plannotator-setup-goal` (interview, facts, `goals/<slug>/plan.md`, gate; without this skill, write that plan and gate it with `plannotator annotate --gate`), then implement the plan one step at a time without editing it, check the result against the facts, and run `plannotator-review` on the diff.
- Medium feature or small fix: write the plan, gate it with `plannotator annotate <plan> --gate`, implement once approved, then `plannotator-review` (optional for a small fix).
- Review the last answer with `plannotator last`; reopen an interrupted gate with `plannotator sessions --open 1`.
- Keep `goals/` out of git and delete `goals/<slug>` once the PR is merged or abandoned.

## Ports for Background Agents

Before launching background agents that may start servers (dev server, API, Storybook, E2E), give each one its own ports so they never collide:

- The main session keeps the project's default ports. Background agent N (1, 2, 3…) uses each default port + 100 × N (3000 → 3100, 3200…).
- Write the assigned ports in the agent's prompt. The agent passes them through env vars or CLI flags (`PORT=3100`), never by editing committed config, checks a port is free before using it, and stops its servers when done.
- Never pick or assume a Plannotator port: read the review's URL (`url`) in `~/.plannotator/sessions/<pid>.json`.

## Quota and Context Check

A hook reports a high quota or context. Quota: give the user the value and reset time, and start the task only once they confirm. Context: before a long task, warn them that a compaction may happen. For the current values, run `node <claude dir>/statusline/refresh-usage.mjs`.

## Review Loop After Each Task

After each task, launch an agent specialized for the side of the task: a back-end agent for back-end work, a front-end agent for front-end work (both for full-stack work). It reviews the changed code and what it touches for:

- DRY: duplicated logic, values or structures that should be shared.
- SRP: functions, classes or modules with more than one reason to change.
- Caveman: wordy comments, docs, logs or messages; keep them terse and exact.
- Ponytail: code, abstractions, options or dependencies that are not needed; the smallest complete change wins.
- Security: input validation at trust boundaries, injection, authentication and authorization, secrets, data exposure.

It applies the needed fixes, runs the relevant tests, then starts a new review round on the result, until a round finds nothing to fix, with 5 rounds at most.

A fix that needs human intervention (product or behavior change, breaking API or data change, migration, credentials or infrastructure, a trade-off between findings) is not applied: the agent writes a report (file and line, problem, proposed fix, impact) that is presented to the user, and the fix is made only after the user answers.

## Auto-Reflection & Continuous Improvement

When you finish a task, self-reflect on what caused trouble, errors, or confusion. Record a short note in MEMORY.md so you do not repeat the same mistakes in future sessions.
