---
description: Remove comments that restate the code and sharpen those that say why
argument-hint: <file-path>
---

Rework the existing comments of the file at "$ARGUMENTS". Do not change the code.

- Remove those that only restate the code.
- Keep those that say why, and make them short and exact. Do not invent a reason.
- Leave as they are those a tool reads: licence headers, lint and compiler directives, type annotations, doc comments the project publishes.
- A comment that contradicts the code: report it, do not guess which is right.
- Follow the project's comment language and conventions.
- Add no comment for the sake of it.
