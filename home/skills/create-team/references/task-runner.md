# Task runner

Contents: The question · Install · Write the recipes · Where the file goes · The rule

Read this once `SKILL.md` finds no runner, or when the request is about one.

## The question

Fill it with the project's own commands, and put the recommended choice first:

> **One tool for the project's commands?** Today they are spread out: {{two or three examples, and where they are}}. A task runner
> gathers them in one file, so that you and the agents type the same short command, for example `just test`. If it is missing here, it
> is installed, and the command is shown first.
>
> - **just**: short commands with arguments, a file that is easy to read. The usual choice, above all when another tool already caches
>   the builds.
> - **task**: skips a long build when its files did not change, has a watch mode, and runs on Windows without Git Bash.
> - **None**: few commands, or one tool already runs them all.

- Recommend `just`, unless a line of `task` or "None" describes this project. Give the reason in a few words, from what you read.
- New project without commands: drop the "Today" sentence.
- To a developer, say also that the file stays in the team's folder, not in git.
- "None": write no file and no rule.

## Install

1. Look for the program: `just --version`, `task --version`. `task` can also be Taskwarrior, whose `--version` prints a bare `2.x` or
   `3.x` too: `task --help` must mention a Taskfile. On Arch, Fedora and Alpine the program is called `go-task`: use that name.
2. Missing: the choice is the agreement to install. Show the command, then run it, with a package manager that is there:

| With | just | task |
|------|------|------|
| Homebrew | `brew install just` | `brew install go-task` |
| winget | `winget install --id Casey.Just --exact` | `winget install --id Task.Task --exact` |
| Scoop | `scoop install just` | `scoop install task` |
| apt | `apt install just`, from Debian 13 and Ubuntu 24.04 | not in Debian or Ubuntu: `task` there is another program |
| dnf (Fedora) | `dnf install just` | `dnf install go-task` |
| pacman | `pacman -S just` | `pacman -S go-task` |
| apk | `apk add just` | `apk add go-task` |
| mise, if the project uses it | `mise use just` | `mise use task` |
| npm, if the project uses it | `npm install -g rust-just` | `npm install -g @go-task/cli` |

`mise use` writes in the project's `mise.toml`: when the recipes stay out of the repository, `mise use -g`.

3. Never run `sudo`, and never pipe a script into a shell. The command needs administrator rights, fails, or no line fits: give the
   person the exact command (or https://just.systems, https://taskfile.dev/docs/installation) and go on without waiting. The report
   says that the recipes were not run.

## Write the recipes

- Only commands that exist in the project: dev, check, test, lint, build first. Run each one; the report names those you did not run.
- No command yet: write no file. The rule stays in `TEAM.md`, and the first item that adds a command creates the file.
- Nothing destructive. A deploy only if the project has one already, and do not run it.
- One line of description each, and a default recipe that lists them. The original commands keep working: a recipe calls them.

`justfile`:

```just
# List the recipes
default:
    @just --justfile "{{justfile()}}" --list

# Run the tests, all or those given
test *args:
    npm test -- {{args}}
```

On Windows `just` needs `sh`, which Git for Windows brings. Someone there without it: add
`set windows-shell := ["powershell.exe", "-NoLogo", "-Command"]`, and keep to commands that both shells accept.

`Taskfile.yml`:

```yaml
version: '3'
tasks:
  default:
    desc: List the tasks
    silent: true
    cmd: '"{{.TASK_EXE}}" --taskfile "{{.ROOT_TASKFILE}}" --list'
  test:
    desc: Run the tests, all or those given after --
    cmd: npm test -- {{.CLI_ARGS}}
  build:
    desc: Build, when a source changed
    sources: ['src/**/*']
    generates: ['dist/**/*']
    cmd: npm run build
```

`sources` makes it skip, and `task --watch build` needs it too. It keeps its state in `.task/`.

## Where the file goes

- **Lead, team files committed**: at the root of the repository, with `.task/` in `.gitignore` for `task`. Give the file to one agent in the ownership table.
  It must be on the main branch before the first item, like the team's files.
- **Developer, or team files not committed**: never in git unless the person asks for it. It goes in the team's folder (`.claude/` when that one is ignored by git), or in a
  folder of theirs outside the repository, and is called from the project or a worktree with its path:

```sh
just --justfile "<folder>/justfile" --working-directory . test
task --taskfile "<folder>/Taskfile.yml" --dir . --temp-dir "<folder>/.task" test
```

  Without `--working-directory` or `--dir`, the commands run in the folder; without `--temp-dir`, `task` leaves `.task/` in the project.

## The rule

Keep the "Every useful dev command" paragraph in the Checks section of `TEAM.md`, with the runner's real command, and write the
recipes in the block under it. File not in git: use the long command above, and replace what the paragraph says of docs, CI
and git hooks with "Nothing in the repository, a commit or a pull request names this file". An existing team: add the paragraph from `templates/TEAM.md`, and
replace the commands that a recipe now covers, in `TEAM.md` and the agents.
