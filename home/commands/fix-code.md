---
description: Fix the lint and format errors of the current project with its own tools
---

Fix the lint and format errors of this project with the tools it already uses.

1. Find its lint and format commands: task runner, scripts, tool config, CI. Prefer the command the project or CI runs over a bare tool call. If there is none, say so and stop.
2. Run the auto-fix, then fix what remains by hand. Repeat until the check passes, or report what you cannot fix.

Do not add or install a tool, and do not disable or ignore rules to make the check pass. If a fix would change what the code does, report it instead.
