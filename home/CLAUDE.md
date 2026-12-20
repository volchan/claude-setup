## Language

Write everything in English: code, comments, documentation, commit messages, PR titles and descriptions, file contents. The only exception is the conversation with the user, which follows the user's language.

## Code Style

Keep code DRY and follow the Single Responsibility Principle: one reason to change per function, class and module; extract shared logic instead of duplicating it. Import directly from source files, not barrel index.ts (enables tree-shaking + clear dependency tracking). Prefer nullish coalescing (??) over ternary for null/undefined checks. Limit ternaries to simple conditions, use if/else for complex ones.

## Testing

E2E selectors: use only data-testid, id, or role with ID-based name. Add data-testid to components if missing.

## Git

Commit messages and PR titles follow Conventional Commits (`type(scope): summary`, e.g. `feat:`, `fix:`, `refactor:`, `chore:`, `docs:`, `test:`; `!` or a `BREAKING CHANGE:` footer for breaking changes). No gitmoji. PRs target main.

## Workflow

Track progress in progress.md, bugs in bug.md, and architectural decisions in decision.md after every run. Before starting a new task, verify remaining context is sufficient; ask the user to compact if low. Write self-documenting code without comments; use temporary logs for debugging but remove them when done.

## Auto-Reflection & Continuous Improvement

When you finish a task, self-reflect on what caused trouble, errors, or confusion. Record a short note in MEMORY.md so you do not repeat the same mistakes in future sessions.

@RTK.md
