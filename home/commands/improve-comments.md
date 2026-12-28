---
description: Remove comments that restate the code and sharpen the others
argument-hint: <file-path>
---

Rework the existing comments of the file at "$ARGUMENTS". Do not change the code and add no comment.

- Remove those that only restate the code.
- Make the others short and exact, without losing a fact. Do not invent a reason.
- Leave as they are licence headers and what a tool or the program reads: lint and compiler directives, type annotations, doc comments and docstrings used by published docs, tests or the code.
- A comment that contradicts the code: report it, do not guess which is right.
- Follow the project's comment conventions.
