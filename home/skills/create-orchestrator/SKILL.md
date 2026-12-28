---
name: create-orchestrator
description: Create or update a project's dev team for Claude Code (orchestrator, specialist agents, shared rules, backlog), or set up the GitHub project its lead steers with (board, branch protection, security, traffic history), also alone, with or without a team. Use when asked to create an orchestrator, a project manager agent or a team of agents, to add a role, or to set up a repository's GitHub project or board ("crée un orchestrateur", "set up agents for this repo", "set up my GitHub project", "I have a team, only the GitHub part is missing"). Not for a single issue, pull request, GitHub setting or subagent.
argument-hint: "[what the project is or needs, the folder of its team, or GitHub setup; optional]"
---

# Create an orchestrator

Request: $ARGUMENTS

Output, in `.claude/` of the project, or of a folder of the person's choice:

| File | Holds | Read by |
|------|-------|---------|
| `TEAM.md` | Rules shared by all: context, who owns which paths, git flow, checks, safety, reporting | every agent |
| `agents/orchestrator.md` | Planning, delegation, model and effort choice, review loop, publishing | main session, `claude --agent orchestrator` |
| `agents/<role>.md` | One specialist: how it works and what it checks | when delegated |
| `backlog.md` | State of the running work, or the whole board without an external tracker. Local, ignored by git | orchestrator |

A rule lives in one place: shared by two agents, it goes in `TEAM.md`; written in the project already (CONTRIBUTING,
DESIGN…), link to it.

## 1. Find the starting point

Read the manifests, README, CLAUDE.md, CONTRIBUTING, CI workflows, `git log --oneline -30`, open issues and PRs
(`gh`), and `.claude/`. Then pick the mode:

- **GitHub only**: the request is about the GitHub setup alone. Read `TEAM.md`, if any, then go to step 6 and change nothing else
  in the team, however old: report in one line that an update exists. No team: ask question 1 of step 2 if the repository
  does not answer it, and offer the team at the end.
- **Update**: the project, the folder given in the request or a folder added to this session holds a team, with
  `.claude/TEAM.md` and an orchestrator. Change only what the request or the drift calls for (moved paths, new area, dead
  command). Never regenerate files: they hold decisions and lessons. Ask nothing that `TEAM.md` answers; no `Role:` line means
  lead, and the files stay where they are. List what `${CLAUDE_SKILL_DIR}/references/update-team.md` says the team lacks, and
  apply only what the person accepts. No task runner is not a question either, unless the request is about it: then follow
  `${CLAUDE_SKILL_DIR}/references/task-runner.md`. Go to steps 5 to 7 after the edit. A team shared by colleagues, when the
  person wants their own: ongoing project instead.
- **Ongoing project**: code and history exist. Conventions come from what the repo does, not from the templates: commit
  style, branches, test commands, languages. Keep existing agents and include them in the team when they fit.
- **New project**: little or no code. Take the stack and goal from the request, start with the smallest team, and put the
  first milestones in the backlog.

## 2. Ask only what the repo cannot answer

One round, 4 questions at most, each with a recommendation; only the task runner, below, and GitHub, step 6, may come after. Skip
one that the request answers. No question tool: ask them as a numbered list in one message, and wait.

1. **Your role on this project?** *Lead*: the team fills the board, creates tickets and publishes as agreed. *Developer*: someone
   else runs the board; the team works on your tickets up to the pull request. Recommend from the owner, `git shortlog -sn HEAD`,
   CODEOWNERS and the protected branch.
2. **Where do the team's files go?** In the repository, committed (recommended to a lead), or in a folder of your choice, not
   committed: outside the repository (recommended to a developer, propose a path) or inside it. The folder they name already
   holds a team: switch to **Update**.
3. **Where are the tickets?** Look first: ticket keys (`ABC-123`) in branches and commits, links in the README and PR template,
   connectors and CLIs of this session (Jira, Linear, GitLab, GitHub Projects, Notion…). Offer what you found.
   - Lead: that tool, GitHub issues with a GitHub Project (existing, or to create), or a local backlog. Recommend where tickets
     are, else GitHub for its repositories, a local backlog for a throwaway.
   - Developer: confirm the tool, the board and how to recognise their tickets (recommended: assigned to them). Never offer to
     create a board. Then read one ticket to prove the access. No access: name the connector or CLI to set up, never ask for a
     token; they paste tickets meanwhile.
4. Lead: **Who merges and publishes, and what may be pushed without asking?** (recommended: branches and PRs of an approved
   batch; merge, tag and release only on request). Developer: **What must an agent never touch?** (production, live config, paid
   services, keys)

Write 3 and 4 for the role you recommend. Another role chosen: ask again only what no longer fits.
A lead's "never touch", and public or private when `gh repo view` does not say it, take the place of a skipped question, after
the task runner. Otherwise assume the strictest and say so in the report. Do not ask about stack, tests or style: read them.

**Task runner**: a justfile, Taskfile, Makefile, mise tasks, or package.json scripts that cover the daily commands (Turborepo or Nx
on top changes nothing) is used as it is, without a question. Two of them: the one the README or CI uses. Its program is missing
here: show the install command of `${CLAUDE_SKILL_DIR}/references/task-runner.md`, and run it once the person agrees. None: read that
file and ask its question, in the place of a skipped one, else alone after the answers.

## 3. Pick the team

Choose from `${CLAUDE_SKILL_DIR}/references/roles.md`. A role is worth an agent when it has its own files **and** its own
checks or pitfalls; otherwise it is a line in a brief. Usual size: 2 to 5 authors, plus `reviewer`, plus `qa-tester`
when checking takes more than one command. No two authors own the same path.

## 4. Write the files

Start from `${CLAUDE_SKILL_DIR}/templates/`: `TEAM.md`, `orchestrator.md` completed by `role-lead.md` or `role-developer.md` (read
only the one chosen), and `specialist.md` once per agent.

- `{{TEAM_DIR}}` is `.claude` for a team in the repository, and the start command is `claude --agent orchestrator`. Files not
  committed: follow `${CLAUDE_SKILL_DIR}/references/custom-folder.md` before writing anything.
- Replace every `{{…}}`, and delete the lines that do not apply. A generic line that fits any project is noise.
- Task runner, found or chosen: the checks name its recipes. None: delete that paragraph of `TEAM.md`.
- Run each check command before writing it down. One that fails today is written with its failure, not as passing.
- The orchestrator's body replaces Claude Code's default system prompt when it runs as the main session: what it needs
  must be in it or in a file it reads. CLAUDE.md is still loaded.
- Frontmatter is YAML: quote a `description` that contains `: `.
- Public repo: write nothing personal in committed files. Lead: follow `${CLAUDE_SKILL_DIR}/references/open-source.md`, keep its
  section in `TEAM.md`, and turn each missing piece into a backlog item (repository settings wait for step 6).
- Tracker: write the answer on the `Tracker:` line of `TEAM.md`; no answer, write `undecided` and the orchestrator asks. In a file
  committed to a public repo, a private tool is named without its URL. Create no ticket now, and no project before step 6.
- Backlog: real items only. Lead: from the request, failing checks, issues and TODOs, decisions as `blocked (user: …)`. Developer:
  the ticket they named, or empty.
- Files committed: add `.claude/backlog.md`, `.claude/settings.local.json` and `.claude/worktrees/` to `.gitignore`.

Do not commit, push or start the backlog: the person reads the team first.

## 5. Verify

```sh
node "${CLAUDE_SKILL_DIR}/scripts/check-team.mjs" <project root> [<folder>, when the team is not in the project]
```

Fix every `error`; explain or fix every `warn`. Then read `TEAM.md` once as a new agent would: could it start work with
that alone?

## 6. Set up GitHub, for a lead

Never proposed to a developer, for a repository hosted elsewhere, or without a remote when the tracker is not GitHub. A developer
or non-admin who asks: say that the lead decides, or which right is missing, and draft the request to them. `TEAM.md` has a
`GitHub setup:` line: ask nothing, unless the request is about it.

- `gh` missing or signed out, or `gh repo view --json viewerPermission` not `ADMIN` on an existing remote: say so in the report,
  and go to step 7.
- No remote: ask whether to create the repository, with its owner, name, and public or private (private when not said). No: write
  `- GitHub setup: declined` under `Tracker:` of `TEAM.md`, if any, and go to step 7. Only after an explicit yes:
  `gh repo create <owner>/<name> --private --source . --remote origin` (`--public` if chosen), without `--push`. Public: apply
  step 4's public repo line.
- Then read `${CLAUDE_SKILL_DIR}/references/github-setup.md` and follow it: a look that changes nothing, then one question. Change
  nothing there before the answer. Run step 5's check again, except in GitHub only.

## 7. Report

The team in one table (agent, owns), the decisions taken by default, the decisions left to the person, and the exact
start command to copy, from the project root. Files committed: `claude --agent orchestrator` (or `"agent": "orchestrator"` in
`.claude/settings.local.json` to make it their default there). Custom folder: the end of `custom-folder.md`. For the
orchestrator, advise Opus at medium effort, high for a large plan: `--model opus --effort medium`.

After step 6: what was set and read back, what was refused and why, where the earlier values are saved, the command that removes
a scheduled job, and what only the person can do, with links. GitHub only: report this paragraph alone.

Say it when it applies: team files that go in the repository must be on the main branch before the first item (a developer, or
a protected branch: through a pull request), since a new worktree holds only committed files. If writes to `.claude/` were
refused, give the draft's location and the command to install it. No commit yet: give the commands for the first one and its
push, which the orchestrator branches from.
