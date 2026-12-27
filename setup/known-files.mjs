// Writes known-files.json: the hash of every version of every file in home/, from git and from the working copy.
// Run it after a change in home/: node setup/known-files.mjs. With --check it writes nothing and exits 1 when one is missing.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { hash, home, walk } from './files.mjs';

const list = fileURLToPath(new URL('./known-files.json', import.meta.url));
const git = (...args) => execFileSync('git', ['-C', `${home}/..`, ...args], { maxBuffer: 1e8 });
if (String(git('rev-parse', '--is-shallow-repository')).trim() !== 'false') {
  console.error('This clone has no full history: run git fetch --unshallow');
  process.exit(1);
}

const old = JSON.parse(fs.readFileSync(list, 'utf8'));
const known = new Map(Object.entries(old).map(([f, hashes]) => [f, new Set(hashes)]));
const add = (f, data) => known.set(f, (known.get(f) ?? new Set()).add(hash(data)));
for (const line of String(git('log', '--format=', '--raw', '-m', '--no-renames', '--no-abbrev', 'HEAD', '--', 'home')).split('\n')) {
  const [, blob, f] = /^:\d+ \d+ \w+ (\w+) [AMT]\thome\/(.+)$/.exec(line) ?? [];
  if (f) add(f, git('cat-file', 'blob', blob));
}
for (const f of walk(home)) add(f, fs.readFileSync(`${home}/${f}`));

const sorted = Object.fromEntries([...known].sort(([a], [b]) => (a < b ? -1 : 1)).map(([f, hashes]) => [f, [...hashes].sort()]));
if (!process.argv.includes('--check')) fs.writeFileSync(list, JSON.stringify(sorted, null, 1) + '\n');
else if (JSON.stringify(sorted) !== JSON.stringify(old)) {
  console.error('setup/known-files.json misses a version of a file in home/: run node setup/known-files.mjs');
  process.exit(1);
}
