---
name: create-team
description: Create or update a project's dev team for Claude Code - a project-manager agent that plans, delegates, runs the review loop and commits, the specialist agents the project needs, shared rules and a backlog. Works on a new project or one already under way, for its lead or for one developer. Use when asked to create a team of agents, a project manager or orchestrator agent, or to add a role ("crée un orchestrateur", "set up agents for this repo"). It changes no GitHub setting. To set up a repository's GitHub project or board, the person types /github-steering - tell them so. Not for a single issue, pull request, GitHub setting or subagent.
argument-hint: "[what the project is or needs, or the folder of its team; optional]"
---

# Create a team

Request: $ARGUMENTS

Output, in `.claude/` of the project, or of a folder of the person's choice:

| File | Holds | Read by |
|------|-------|---------|
| `TEAM.md` | Rules shared by all: context, who owns which paths, git flow, checks, safety, reporting | every agent |
| `agents/project-manager.md` | Planning, delegation, model and effort choice, review loop, publishing | main session, `claude --agent project-manager` |
| `agents/<role>.md` | One specialist: how it works and what it checks | when delegated |
| `backlog.md` | State of the running work, or the whole board without an external tracker; old lines and notes in `backlog-history.md`. Local, ignored by git | project manager |

A rule lives in one place: shared by two agents, it goes in `TEAM.md`; written in the project already (CONTRIBUTING,
DESIGN…), link to it.

## 1. Find the starting point

Read the manifests, README, CLAUDE.md, CONTRIBUTING, CI workflows, `git log --oneline -30`, open issues and PRs
(`gh`), and `.claude/`. A request for the GitHub setup alone (project, board, protection): change nothing, say to type
`/github-steering` (with the team's folder, if the request names one), and stop. Else pick the mode:

- **Update**: the project, the folder given in the request or a folder added to this session holds a team, with
  `.claude/TEAM.md` and an agent `project-manager`, or `orchestrator`, its former name, with or without a prefix. That agent
  keeps its name, unless the person accepts the rename: use it wherever this skill says `project-manager`. Change only what the
  request or the drift calls for (moved paths, new area, dead command). Never regenerate files: they hold decisions and lessons. Ask nothing that `TEAM.md` answers; no `Role:` line means
  lead, and the files stay where they are, unless the person asks to move them into `.claude/`. List what
  `${CLAUDE_SKILL_DIR}/references/update-team.md` says the team lacks, and apply only what the person accepts. No task runner is
  not a question either, unless the request is about it: then follow `${CLAUDE_SKILL_DIR}/references/task-runner.md`. Go to steps 5 and 6 after the edit. A team shared by colleagues, when the
  person wants their own: ongoing project instead.
- **Ongoing project**: it holds work of its own, even in a single commit. Conventions come from what the repo does, not from the
  templates: commit style, branches, test commands, languages. Keep existing agents and include them in the team when they fit.
- **New project**: nothing of its own yet: empty, a README, or what a generator wrote. Take the stack and goal from the request,
  start with the smallest team, and put the first milestones in the backlog.

## 2. Ask only what the repo cannot answer

One round, 4 questions at most, each with a recommendation; only the task runner, below, may come after. Skip one
that the request answers. No question tool: ask them as a numbered list in one message, and wait.

1. **Your role on this project?** *Lead*: the team fills the board, creates tickets and publishes as agreed. *Developer*: someone
   else runs the board; the team works on your tickets up to the pull request. Recommend from the owner, `git shortlog -sn HEAD`,
   CODEOWNERS and the protected branch.
2. **Where do the team's files go?** Show all these choices, even when you shorten the questions. Leave out only the second when
   git tracks a file there (`git ls-files .claude`), and the first when the request says "not committed", which does not say where.
   - *`.claude/`, committed* (recommended to a lead): colleagues and worktrees get the team.
   - *`.claude/`, ignored by git*: in the project, on this computer only.
   - *Outside the repository, in `<path>`* (recommended to a developer): the full path, without `~`, in the choice itself. Propose
     `claude-teams/<project>` in their home folder, unless it is synced (iCloud, Dropbox) or in a repository that is pushed.

   Another folder, inside the repository too, is a free answer. Never write in a path that they have not seen. The folder
   they choose already holds a team: switch to **Update**.
3. **Where are the tickets?** Look first: ticket keys (`ABC-123`) in branches and commits, links in the README and PR template,
   connectors and CLIs of this session (Jira, Linear, GitLab, GitHub Projects, Notion…). Offer what you found.
   - Lead: that tool, GitHub issues with a GitHub Project (existing, or to create), or a local backlog. Recommend where tickets
     are, else GitHub for its repositories, a local backlog for a throwaway or without a remote.
   - Developer: confirm the tool, the board and how to recognise their tickets (recommended: assigned to them). Never offer to
     create a board. Then read one ticket to prove the access. No access: name the connector or CLI to set up, never ask for a
     token; they paste tickets meanwhile.
4. Lead: **Who merges and publishes, and what may be pushed without asking?** (recommended: branches and PRs of an approved
   batch; merge, tag and release only on request). Developer: **What must an agent never touch?** (production, live config, paid
   services, keys)

Write 3 and 4 for the role you recommend. Another role chosen: ask again only what no longer fits.
A lead's "never touch", and public or private when `gh repo view` does not say it, take the place of a skipped question, after
the task runner. Otherwise assume the strictest and say so in the report; for the visibility, that is public: nothing
private in the files. Do not ask about stack, tests or style: read them.

**Task runner**: a justfile, Taskfile, Makefile, mise tasks, or package.json scripts that cover the daily commands (Turborepo or Nx
on top changes nothing) is used as it is, without a question. Two of them: the one the README or CI uses. Its program is missing
here: show the install command of `${CLAUDE_SKILL_DIR}/references/task-runner.md`, and run it once the person agrees. None: read that
file and ask its question, in the place of a skipped one, else alone after the answers.

## 3. Pick the team

Choose from `${CLAUDE_SKILL_DIR}/references/roles.md`. A role is worth an agent when it has its own files **and** its own
checks or pitfalls; otherwise it is a line in a brief. Usual size: 2 to 5 authors, plus `reviewer`, plus `qa-tester`
when checking takes more than one command. No two authors own the same path.

## 4. Write the files

Start from `${CLAUDE_SKILL_DIR}/templates/`: `TEAM.md`, `project-manager.md` completed by `role-lead.md` or `role-developer.md` (read
only the one chosen), and `specialist.md` once per agent.

- Files committed: `{{TEAM_DIR}}` is `.claude`, and the start command is `claude --agent project-manager`. Files not
  committed, in `.claude/` or elsewhere: follow `${CLAUDE_SKILL_DIR}/references/custom-folder.md` before writing anything.
- Replace every `{{…}}`, and delete the lines that do not apply. A generic line that fits any project is noise.
- Task runner, found or chosen: the checks name its recipes. None: delete that paragraph of `TEAM.md`.
- Run each check command before writing it down. One that fails today is written with its failure, not as passing.
- The project manager's body replaces Claude Code's default system prompt when it runs as the main session: what it needs
  must be in it or in a file it reads. CLAUDE.md is still loaded.
- Frontmatter is YAML: quote a `description` that contains `: `.
- Public repo: write nothing personal in committed files. Lead: follow `${CLAUDE_SKILL_DIR}/references/open-source.md`, keep its
  section in `TEAM.md`, and turn each missing piece into a backlog item (not the repository settings: `/github-steering`).
- Tracker: write the answer on the `Tracker:` line of `TEAM.md`; no answer, write `undecided` and the project manager asks. In a file
  committed to a public repo, a private tool is named without its URL. Create no ticket, project or repository, and change no
  GitHub setting: that is `/github-steering`. A lead with a repository on GitHub, or no remote and a GitHub
  tracker: add `- GitHub setup: not done` under `Tracker:`.
- Backlog: real items only. Lead: from the request, failing checks, issues and TODOs, decisions as
  `you — todo (choose: …)`. Developer: the ticket they named, or empty. Line format: the role file's `Backlog` section.
- Files committed: add `.claude/backlog*.md`, `.claude/settings.local.json` and `.claude/worktrees/` to `.gitignore`.

Do not commit, push or start the backlog: the person reads the team first.

## 5. Verify

```sh
node "${CLAUDE_SKILL_DIR}/scripts/check-team.mjs" <project root> [<folder>, when the team is not in the project]
```

Fix every `error`; explain or fix every `warn`. Then read `TEAM.md` once as a new agent would: could it start work with
that alone?

## 6. Report

The team in one table (agent, owns), the decisions taken by default, the decisions left to the person, and the exact
start command to copy, from the project root. Team in `.claude/`, committed or not: `claude --agent project-manager` (or
`"agent": "project-manager"` in `.claude/settings.local.json` to make it their default there). Another folder: the command of
`custom-folder.md`. Files not committed: also what that page says to tell them. For the project manager, advise Opus at medium
effort, high for a large plan: `--model opus --effort medium`.

Say it when it applies: committed team files must be on the main branch before the first item (a developer, or
a protected branch: through a pull request), since a new worktree holds only committed files. If writes to `.claude/` were
refused, give the draft's location and the command to install it. No commit yet: give the commands for the first one and its
push, which the project manager branches from. Committed team files, or a new line in `.gitignore`: give their commit and push before the line
below, whose command protects the branch. No remote: the commits only, no push.

The lead of step 4's Tracker line, `GitHub setup:` absent or `not done`, and a `github-steering` folder next to
`${CLAUDE_SKILL_DIR}`: end with one line, in their language: "To set up the board, the branch protection and the security settings
on GitHub, type `/github-steering`" (custom folder: `/github-steering <folder>`). Not a question, and none of it here, even with a
yes: that is for the team.
