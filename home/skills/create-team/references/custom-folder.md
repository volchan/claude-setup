# Team files outside git

`{{TEAM_DIR}}` is an absolute path, without `~`: a worktree does not hold these files.

A `.claude/` or CLAUDE.md that the repository shares stays untouched. Read them, and follow them: they win over the templates.

## In `.claude/`, ignored by git

- Only when git tracks nothing there (`git ls-files .claude`). A file already there, such as `settings.local.json` or an agent, is never overwritten.
- `{{TEAM_DIR}}` is the `.claude` of the project in the main checkout, the first line of `git worktree list`; without git yet,
  of the project root. Work from there: the ignore line, the checks and the start command are for that checkout.
- Before writing the first file, unless `git check-ignore .claude/` prints it already, hide the folder:
  - Lead: the line `/.claude/` in the `.gitignore` of the project root. It works before `git init` too.
  - Developer: the line `/<path of the folder from the repository's top>/`, `/.claude/` most often, in the file that
    `git rev-parse --git-path info/exclude` names. Never use `.gitignore`: the team would see it.
- Start from the main checkout: `claude --agent project-manager`, without `--add-dir`.

Tell the person: no other copy exists, and `git clean -fdx` deletes it. If the repository shares a `.claude/` one day, git replaces the
ignored files of the same name without a word: move the team out first.

## In a folder of its own

The folder holds what a repository would: `<folder>/.claude/TEAM.md`, `<folder>/.claude/agents/*.md`,
`<folder>/.claude/backlog.md`. One folder per project. Claude Code finds the agents with `--add-dir`.

- Outside the repository (recommended): for example `~/claude-teams/<project>`. Not under `~/.claude`, in a repository
  that is pushed (dotfiles), or in a synced folder (iCloud, Dropbox).
- Inside it: agents isolated in a worktree cannot write there. Hide it first, as a developer does above.
- `{{TEAM_DIR}}` is the absolute path of `<folder>/.claude`.
- An agent of the repository has the same name (`project-manager`, `reviewer`…)? Which one wins is not documented: name yours
  `my-project-manager`, `my-reviewer`, in the file name, `name:`, the table of `TEAM.md`, the project manager's text and the start command.
- Agents of the repository may join the table of `TEAM.md`. Do not copy or edit them.

Start it from the project root, with the real path, quoted:

```sh
claude --add-dir "<folder>" --agent project-manager
```

Tell the person:

- The folder is passed at each launch. A shell alias is theirs to add. `permissions.additionalDirectories` in the project's
  `.claude/settings.local.json` also works, but leaves a file in the repository's folder.
- Claude may ask before writing the backlog, depending on the permission mode: the folder is outside the project.
- After an edit of an agent, restart the session.
- To update the team later: `/create-team <folder>`. Nothing in the repository says where it is.

## Checking

`git status --short` in the project shows nothing that was not there before, apart from a lead's `.gitignore`.
