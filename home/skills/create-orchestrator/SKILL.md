---
name: create-orchestrator
description: Create or update a project's dev team for Claude Code - an orchestrator agent that plans, delegates, runs the review loop and commits, the specialist agents the project needs, shared rules and a backlog. Works on a new project or one already under way. Use when asked to create an orchestrator, a project manager agent, a team of agents, or to add a role to an existing team ("crée un agent orchestrateur", "set up agents for this repo").
argument-hint: "[what the project is or needs, optional]"
---

# Create an orchestrator

Request: $ARGUMENTS

Output, in the project's `.claude/`:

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

- **Update**: `.claude/agents/orchestrator.md` exists. Change only what the request or the drift calls for (moved paths, new
  area, dead command). Never regenerate files: they hold decisions and lessons. Go to step 5 after the edit.
- **Ongoing project**: code and history exist. Conventions come from what the repo does, not from the templates: commit
  style, branches, test commands, languages. Keep existing agents and include them in the team when they fit.
- **New project**: little or no code. Take the stack and goal from the request, start with the smallest team, and put the
  first milestones in the backlog.

## 2. Ask only what the repo cannot answer

One round, 4 questions at most, each with a recommendation. The first one is always asked, unless `TEAM.md` answers it:

- Where do the work items live: GitHub issues with a GitHub Project (existing, or to create), a tool already in use (Jira,
  Linear…), or a local backlog? Look first, as the template's "Tracker" section says, and offer what you found.
- Who merges and publishes, and what may be pushed without asking? (recommended: branches and PRs of an approved batch;
  merge, tag and release only on request)
- Public or private, open to contributors? (skip if `gh repo view` says it)
- What must an agent never touch? (production, live config, paid services, keys)

Do not ask about stack, tests or style: read them.

## 3. Pick the team

Choose from `${CLAUDE_SKILL_DIR}/references/roles.md`. A role is worth an agent when it has its own files **and** its own
checks or pitfalls; otherwise it is a line in a brief. Usual size: 2 to 5 authors, plus `reviewer`, plus `qa-tester`
when checking takes more than one command. No two authors own the same path.

## 4. Write the files

Start from `${CLAUDE_SKILL_DIR}/templates/`: `TEAM.md`, `orchestrator.md`, and `specialist.md` once per role.

- Replace every `{{…}}`, and delete the lines that do not apply. A generic line that fits any project is noise.
- Run each check command before writing it down. One that fails today is written with its failure, not as passing.
- The orchestrator's body replaces Claude Code's default system prompt when it runs as the main session: what it needs
  must be in it or in a file it reads. CLAUDE.md is still loaded.
- Frontmatter is YAML: quote a `description` that contains `: `.
- Public repo: follow `${CLAUDE_SKILL_DIR}/references/open-source.md`. Keep its section in `TEAM.md`, turn each missing
  piece into a backlog item, and write nothing personal in committed files.
- Tracker: write the answer on the `Tracker:` line of `TEAM.md`; no answer, write `undecided` and the orchestrator asks. In a public
  repo, a private tool is named without its URL. Create no project or ticket now: the orchestrator does it.
- Backlog: real items only, from the request, failing checks, issues and TODOs. Decisions are `blocked (user: …)`.
- Add `.claude/backlog.md`, `.claude/settings.local.json` and `.claude/worktrees/` to `.gitignore`.

Do not commit, push or start the backlog: the person reads the team first.

## 5. Verify

```sh
node "${CLAUDE_SKILL_DIR}/scripts/check-team.mjs" <project root>
```

Fix every `error`; explain or fix every `warn`. Then read `TEAM.md` once as a new agent would: could it start work with
that alone?

## 6. Report

The team in one table (agent, owns), the decisions taken by default, the decisions left to the person, and how to start:
`claude --agent orchestrator` from the project root (or `"agent": "orchestrator"` in `.claude/settings.local.json` to make it
their default there).

Say it when it applies: the team files must be committed on the main branch before the first item, since a new worktree
holds only committed files. If writes to `.claude/` were refused, give the draft's location and the command to install it.
