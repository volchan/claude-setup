# Role catalog

Take what the project needs, rename to its vocabulary, merge roles that would share files.
Model and effort are defaults: the project manager overrides them per item. Never write Fable, alias or full ID, as a
default in an agent or in the project manager's table, even if the person used it before: the project manager asks for each run.

## Always

| Role | Does | Default |
|------|------|---------|
| `project-manager` | Plans, delegates, tracks, commits. Writes no product code | inherit |
| `reviewer` | Reviews one change in bounded rounds and fixes what it finds: correctness, security, project conventions, DRY and SRP, ponytail (what to delete), caveman (what is wordy), docs. One line per finding | opus, high |

## Authors

| Role | Take it when | Its own checks and pitfalls |
|------|--------------|-----------------------------|
| `backend-engineer` | API, services, jobs | Input validation, authorization on every route, error shapes, integration tests |
| `frontend-engineer` | Web UI | Design system, empty, loading and error states, i18n, accessibility, E2E selectors |
| `mobile-engineer` | iOS, Android, React Native, Flutter | Offline, permissions, store rules, real device |
| `desktop-engineer` | Tauri, Electron, native | IPC surface, signing, per-OS paths |
| `database-engineer` | Schema changes are frequent or risky | Reversible migrations, locks, indexes, backfill |
| `data-engineer` | Pipelines, ML, analytics | Idempotent runs, schema drift, sample data only |
| `library-engineer` | Published package or SDK | Public API, SemVer, types, supported version matrix |
| `cli-engineer` | Command line tool | Exit codes, `--help`, pipes, no TTY, three OSes |
| `installer-engineer` | Installs on other people's machines | Backup, idempotence, uninstall, scratch HOME, paths with spaces |
| `config-curator` | Ships prompts, skills, rules, presets | Every line earns its tokens, no contradiction, safe defaults |
| `infra-engineer` | IaC, containers, deployment | Plan before apply, least privilege, rollback |
| `release-engineer` | CI, versions, public project files | Pinned actions, minimal token rights, reproducible release |
| `docs-writer` | Docs have their own readers or languages | Commands run as written, screenshots match, languages in sync |
| `designer` | UI choices precede code | 2 to 4 options, recommendation first, code waits for the pick |

## Planning and checking (own no product file)

| Role | Take it when | Default |
|------|--------------|---------|
| `architect` | Optional, never in the first team proposed: a subject spans several authors and the split is not obvious. Before the code, a short plan: boundaries between agents, interfaces, order, risks. The project manager splits ordinary work itself | opus, high, read-only |
| `qa-tester` | Checking spans machines, OSes or a running app | sonnet, medium |
| `security-auditor` | Handles secrets, money, personal data, or runs on other people's machines | opus, high, read-only |
| `performance-engineer` | A measured budget exists | sonnet, high |
