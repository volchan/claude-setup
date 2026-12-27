// Checks a project's agent team: frontmatter, leftovers from the templates, and the ownership table of TEAM.md.
// Usage: node check-team.mjs [project root]. Exit 1 on an error; warnings alone exit 0.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] ?? '.');
const claude = path.join(root, '.claude'), agentsDir = path.join(claude, 'agents');
const errors = [], warns = [];
const read = f => { try { return fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n'); } catch { errors.push(`${path.relative(root, f)}: missing`); return ''; } };

const MODELS = /^(inherit|haiku|sonnet|opus|fable|claude-[\w.-]+)$/, EFFORTS = /^(low|medium|high|xhigh|max)$/;
const team = read(path.join(claude, 'TEAM.md'));
read(path.join(agentsDir, 'orchestrator.md'));
if (team && !/^- Tracker: \S/m.test(team)) warns.push('TEAM.md: no "- Tracker:" line, the orchestrator will ask');
if (/\{\{/.test(team)) errors.push('TEAM.md: {{placeholder}} left');

const agents = fs.existsSync(agentsDir) ? fs.readdirSync(agentsDir).filter(f => f.endsWith('.md')).map(f => f.slice(0, -3)) : [];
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
  if (effort && !EFFORTS.test(effort)) err(`unknown effort "${effort}"`);
  if (/\{\{/.test(text)) err('{{placeholder}} left');
  if (!text.includes('TEAM.md')) err('does not read TEAM.md');
}

// Ownership table: | `agent` | `path`, `path/` |
const owned = [], listed = new Set();
const section = team.split(/^## /m).find(s => s.startsWith('Who owns what')) ?? '';
for (const [, a, cell] of section.matchAll(/^\|\s*`([\w-]+)`\s*\|(.*)\|\s*$/gm)) {
  listed.add(a);
  for (const [, p] of cell.matchAll(/`([^`]+)`/g)) owned.push([a, p.replace(/\/$/, '')]);
}
if (team && !listed.size) errors.push('TEAM.md: no "Who owns what" table');
for (const a of listed) if (!agents.includes(a)) errors.push(`TEAM.md: ${a} has no agent file`);
for (const a of agents) if (listed.size && !listed.has(a)) warns.push(`agents/${a}.md: not in the ownership table`);
owned.forEach(([a, p], i) => {
  if (!fs.existsSync(path.join(root, p))) warns.push(`TEAM.md: ${p} (${a}) does not exist yet`);
  for (const [b, q] of owned.slice(i + 1)) if (p === q || p.startsWith(q + '/') || q.startsWith(p + '/')) errors.push(`TEAM.md: ${a} (${p}) and ${b} (${q}) overlap`);
});

for (const w of warns) console.log(`warn: ${w}`);
for (const e of errors) console.log(`error: ${e}`);
console.log(errors.length ? `${errors.length} error(s)` : `ok: ${agents.length} agents, ${owned.length} owned paths`);
process.exit(errors.length ? 1 : 0);
