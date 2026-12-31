// Checks a project's agent team: frontmatter, leftovers from the templates, and the ownership table of TEAM.md.
// Usage: node check-team.mjs [project root] [folder that holds the team's .claude, when it is not the root].
// Exit 1 on an error; warnings alone exit 0.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] || '.');
const home = path.resolve(process.argv[3] || root), apart = home !== root;
const claude = path.join(home, '.claude'), agentsDir = path.join(claude, 'agents');
const errors = fs.existsSync(root) ? [] : [`${root}: no such project`], warns = [];
const read = f => { try { return fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n'); } catch { errors.push(`${path.relative(home, f)}: missing`); return ''; } };

const MODELS = /^(inherit|haiku|sonnet|opus|fable|claude-[\w.-]+)$/, EFFORTS = /^(low|medium|high|xhigh|max)$/;
const team = read(path.join(claude, 'TEAM.md'));
if (team && !/^- Tracker: \S/m.test(team)) warns.push('TEAM.md: no "- Tracker:" line, the project manager will ask');
const role = team.match(/^- Role:[ \t]*(.*)$/m)?.[1].trim();
if (role !== undefined && !/^(lead|developer)$/.test(role)) errors.push(`TEAM.md: role "${role}" is not lead or developer`);
if (/\{\{/.test(team)) errors.push('TEAM.md: {{placeholder}} left');

const list = dir => fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.md')).map(f => f.slice(0, -3)) : [];
const agents = list(agentsDir), projectDir = path.join(root, '.claude', 'agents');
const theirs = apart ? list(projectDir).map(f => read(path.join(projectDir, f + '.md')).match(/^name:[ \t]*["']?([\w-]+)/m)?.[1] ?? f) : [];
// orchestrator: the former name of the project manager, which teams keep.
if (!agents.some(a => /^(.+-)?(project-manager|orchestrator)$/.test(a))) errors.push('agents/project-manager.md: missing');

// 0: git ignores the file. 1: git would add it, or follows it already. Any other code: no git, no repository here, or a folder outside it.
const checkIgnore = f => spawnSync('git', ['check-ignore', '-q', '--', path.join(claude, f)], { cwd: root }).status;

// A team that git does not hold, apart from the project or ignored in it: a worktree lacks its files, only their absolute path works.
const absolute = apart || checkIgnore('TEAM.md') === 0;
const slash = s => s.replace(/\\/g, '/'), here = slash(claude) + '/';
const checkPaths = (text, err) => {
  const stray = absolute && slash(text).split(here).join('').match(/[^\s`"']*\.claude\/(TEAM|backlog(-history)?)\.md/)?.[0];
  if (stray) err(`${stray}: write the absolute path, in ${claude}`);
};
checkPaths(team, m => errors.push(`TEAM.md: ${m}`));

for (const a of agents) {
  const text = read(path.join(agentsDir, a + '.md')), front = text.match(/^---\n([\s\S]*?)\n---\n/)?.[1];
  const err = m => errors.push(`agents/${a}.md: ${m}`);
  if (!front) { err('no frontmatter'); continue; }
  const field = k => front.match(new RegExp(`^${k}:[ \\t]*(.*)$`, 'm'))?.[1].trim();
  const description = field('description'), model = field('model'), effort = field('effort');
  if (field('name') !== a) err(`name "${field('name')}" is not the file name`);
  if (!description) err('no description');
  else if (!/^["'>|]/.test(description) && /: /.test(description)) err('description contains ": ", quote it');
  if (model && !MODELS.test(model)) err(`unknown model "${model}"`);
  else if (/fable/i.test(model ?? '')) warns.push(`agents/${a}.md: model is Fable, set another: the project manager asks before each run on Fable`);
  if (effort && !EFFORTS.test(effort)) err(`unknown effort "${effort}"`);
  if (/\{\{/.test(text)) err('{{placeholder}} left');
  if (!slash(text).includes(absolute ? here + 'TEAM.md' : 'TEAM.md')) err(`does not read ${absolute ? `${path.join(claude, 'TEAM.md')}: git does not hold this team, a worktree needs the absolute path` : 'TEAM.md'}`);
  else checkPaths(text, err);
  if (theirs.includes(a)) err('the project has an agent of this name, rename yours');
}

// Ownership table: | `agent` | `path`, `path/` |
const owned = [], listed = new Set();
const section = team.split(/^## /m).find(s => s.startsWith('Who owns what')) ?? '';
for (const [, a, cell] of section.matchAll(/^\|\s*`([\w-]+)`\s*\|(.*)\|\s*$/gm)) {
  listed.add(a);
  for (const [, p] of cell.matchAll(/`([^`]+)`/g)) owned.push([a, p.replace(/\/$/, '')]);
}
if (team && !listed.size) errors.push('TEAM.md: no "Who owns what" table');
for (const a of listed) if (!agents.includes(a) && !theirs.includes(a)) errors.push(`TEAM.md: ${a} has no agent file`);
for (const a of agents) if (listed.size && !listed.has(a)) warns.push(`agents/${a}.md: not in the ownership table`);
owned.forEach(([a, p], i) => {
  if (!fs.existsSync(path.resolve(root, p))) warns.push(`TEAM.md: ${p} (${a}) does not exist yet`);
  for (const [b, q] of owned.slice(i + 1)) if (p === q || p.startsWith(q + '/') || q.startsWith(p + '/')) errors.push(`TEAM.md: ${a} (${p}) and ${b} (${q}) overlap`);
});

// The backlog is local.
if (checkIgnore('backlog-history.md') === 1) {
  errors.push(`${slash(path.relative(root, claude))}/backlog-history.md: not ignored by git, ${apart ? 'hide the folder of the team in .git/info/exclude' : 'add .claude/backlog*.md to .gitignore'}; if it is committed, run git rm --cached on it too`);
}

for (const w of warns) console.log(`warn: ${w}`);
for (const e of errors) console.log(`error: ${e}`);
console.log(errors.length ? `${errors.length} error(s)` : `ok: ${agents.length} agents, ${owned.length} owned paths`);
process.exit(errors.length ? 1 : 0);
