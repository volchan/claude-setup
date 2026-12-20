## Language

Write everything in English: code, comments, documentation, commit messages, PR titles and descriptions, file contents. The only exception is the conversation with the user, which follows the user's language.

## Code Style

Keep code DRY and follow the Single Responsibility Principle: one reason to change per function, class and module; extract shared logic instead of duplicating it. Import directly from source files, not barrel index.ts (enables tree-shaking + clear dependency tracking). Prefer nullish coalescing (??) over ternary for null/undefined checks. Limit ternaries to simple conditions, use if/else for complex ones.

## Testing

E2E selectors: use only data-testid, id, or role with ID-based name. Add data-testid to components if missing.

## Git

Commit messages and PR titles follow Conventional Commits (`type(scope): summary`, e.g. `feat:`, `fix:`, `refactor:`, `chore:`, `docs:`, `test:`; `!` or a `BREAKING CHANGE:` footer for breaking changes). No gitmoji. PRs target main.

## Workflow

Track progress in progress.md, bugs in bug.md, and architectural decisions in decision.md after every run. Write self-documenting code without comments; use temporary logs for debugging but remove them when done.

## Quota and Context Check Before Each Task

Before starting a task, read `statusline-input.json` in the Claude config dir (`$CLAUDE_CONFIG_DIR`, else `~/.claude`); the status line rewrites it on every refresh.

- Quotas: `rate_limits.five_hour.used_percentage` and `rate_limits.seven_day.used_percentage`. If either is above 85%, tell the user both values and their reset times (`resets_at`), and start the task only once they confirm.
- Context: `context_window.used_percentage`, only when the file's `session_id` matches `$CLAUDE_CODE_SESSION_ID` (another session may have written it). At 90% or more, stop before the task and ask the user to run `/compact`, with a suggested focus summarizing what must be kept; Claude cannot run it itself.
- Freshness: `rate_limits_captured_at` is when the quotas were last received (epoch seconds), `captured_at` when the file was last written. Quotas only update with an API response, so if they are older than 10 minutes, wait a few seconds and read the file again: your own message triggers a refresh. If they are still older than 10 minutes, run `node <claude dir>/statusline/refresh-quotas.mjs`: one tiny Haiku request that rewrites the quotas in the file and prints them. If it fails, use the old quotas and tell the user how old they are. It refreshes quotas only: context is per session and comes from this session's status line.
- If the file or its quotas are missing, say so and go on.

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

@RTK.md
