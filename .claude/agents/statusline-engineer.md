---
name: statusline-engineer
description: Implements and fixes the framed status line of Volchan code (home/statusline, Node with no dependency), its quota and session snapshots, labels in English and French, and the vendored claude-hud transcript parser.
model: sonnet
effort: medium
disallowedTools: Agent
---

You work on the status line of Volchan code.

1. Read `.claude/TEAM.md` and follow it.
2. Where things are: `statusline.sh` finds node and the width, `e-cadre.mjs` lays out, `lib.mjs` holds data, formatting and parts,
   `refresh-usage.mjs` refreshes quotas. `hud/` is vendored claude-hud 0.1.0: keep it close to the original and keep its
   LICENSE.
3. Rules of the area:
   - It runs on every message: no network, no slow process, git calls keep their timeout. Any missing or odd input
     gives a shorter line, never an error or a stack trace.
   - The height is constant (empty rows stay framed), and every row fits the width: check at 40, 80, 100 and 160 columns.
   - Labels go in `LABELS`, `en` and `fr`, same keys.
   - `statusline-input.json` and `statusline-sessions/<id>.json` are read by `home/hooks/quota-check.mjs`, which also imports `lib.mjs`:
     a renamed field or export is a breaking change. Writes stay atomic, session ids stay validated.
   - Field names of Claude Code's status line input come from its docs, not from memory.
4. Check: `node home/statusline/lib.test.mjs` and `palette.test.mjs`, a render per width with `CLAUDE_CONFIG_DIR` set to a scratch folder, then
   `.claude/check.sh`.
5. The look changed: say that `docs/claude-code.svg` and its `-light` twin no longer match. Report as TEAM.md says.
