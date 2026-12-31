// Fails when the docs give a version, an option, a path or a link that is not there: node .claude/check-docs.mjs
// With --write, it first puts the newest release of CHANGELOG.md in the commands of README.md and INSTALL.md.
// It cannot tell whether a sentence is still true. The numbers of README.md are checked in docs/installer-images.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.chdir(path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const wrong = [], read = file => fs.readFileSync(file, 'utf8');
// New files count, those that git ignores do not.
const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' }).split('\0').filter(f => f && fs.existsSync(f));
// A path, a folder, or a path with *.
const matching = name => new RegExp(`^${name.replace(/\/$/, '').replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '[^/]*')}(/|$)`);
const exists = name => files.some(f => matching(name).test(f));
// The text without its code blocks and spans, and each line of code.
function split(text) {
  const code = [], keep = (_, inside) => { code.push(...inside.split('\n')); return ''; };
  return { prose: text.replace(/^ *```.*\n([\s\S]*?)^ *```$/gm, keep).replace(/`((?:[^`\n]|\n(?!\s*\n))+)`/g, (all, inside) => keep(all, inside.replace(/\n/g, ' '))), code };
}

// Test versions are not for the README.
const latest = /^## \[(\d+\.\d+\.\d+)\]/m.exec(read('CHANGELOG.md'))[1];
const VERSION = /(--version |volchan-code-|Volchan code v|release download v|refs\/tags\/v|in place of `)(\d+\.\d+\.\d+)/g;
const help = execFileSync(process.execPath, ['setup/install.mjs', '.', '', '', '', '', '--help'], { encoding: 'utf8' });
// --version is for get.sh and get.ps1, which give the others to the installer.
const options = [...help.matchAll(/^ +(--[a-z-]+)/gm)].map(([, option]) => option), known = [...options, '--version'];
// Those of a line of code that is an option, or from the name of an installer on.
const optionsIn = code => code.flatMap(line => /(^--[a-z]|(install|get)\.(sh|ps1)).*/.exec(line)?.[0].match(/(?<![\w-])--[a-z][a-z-]*/g) ?? []);
if (!options.length) wrong.push('install.sh --help: no option found: update .claude/check-docs.mjs');
for (const file of ['README.md', 'INSTALL.md']) {
  if (process.argv[2] === '--write') fs.writeFileSync(file, read(file).replace(VERSION, `$1${latest}`));
  const text = read(file), versions = [...text.matchAll(VERSION)], { code } = split(text);
  if (!versions.length) wrong.push(`${file}: no version found in its commands: update VERSION in .claude/check-docs.mjs`);
  for (const [all, , version] of versions) if (version !== latest) wrong.push(`${file} says "${all}", but the newest release of CHANGELOG.md is ${latest}. Run: node .claude/check-docs.mjs --write`);
  const given = optionsIn(code);
  if (file === 'README.md') for (const option of options) if (!given.includes(option)) wrong.push(`${file}: the option ${option} of install.sh is missing: add it`);
}

const table = /^## Contents\n([\s\S]*?)^## /m.exec(read('README.md'))[1];
const listed = [...table.matchAll(/^\| (`.*?) \|/gm)].flatMap(([, cell]) => split(cell).code);
for (const name of listed) if (!exists(name)) wrong.push(`README.md: there is no ${name} in this repo: correct it`);
for (const f of files.filter(f => f.startsWith('home/') && !f.endsWith('.test.mjs'))) if (!listed.some(name => matching(name).test(f))) wrong.push(`README.md: ${f} is not in the table of "Contents": add it`);
for (const skill of new Set(files.map(f => /^home\/skills\/([^/]+)\//.exec(f)?.[1]).filter(Boolean))) if (!table.includes(`\`${skill}\``)) wrong.push(`README.md: the skill ${skill} is not in the table of "Contents": add it`);

// The anchors that GitHub gives to the titles of a file.
function anchors(file) {
  const seen = {};
  return [...read(file).replace(/^ *```[\s\S]*?^ *```$/gm, '').matchAll(/^#+ +(.+)$/gm)].map(([, title]) => {
    const slug = title.trim().toLowerCase().replace(/\]\([^)]*\)/g, '').replace(/[^\p{L}\p{N}_ -]/gu, '').replaceAll(' ', '-'), n = seen[slug] = (seen[slug] ?? -1) + 1;
    return n ? `${slug}-${n}` : slug;
  });
}
const HERE = 'https://github.com/volchan/volchan-code#';
for (const file of files.filter(f => /^([^/]+\.md|\.claude\/.*\.md|\.github\/.*\.(md|yml))$/.test(f))) {
  const { prose, code } = split(read(file));
  for (const [, link] of prose.matchAll(/(?:\]\(|(?:href|src)=")([^)"\s]+)/g)) {
    if (/^[a-z]+:/.test(link) && !link.startsWith(HERE)) continue;
    const [to, anchor] = link.replace(HERE, '/README.md#').split('#'), target = to ? path.posix.join(to.startsWith('/') ? '.' : path.posix.dirname(file), to) : file;
    if (!exists(target)) wrong.push(`${file}: the link ${link} leads to no file: correct it`);
    else if (anchor && target.endsWith('.md') && !anchors(target).includes(anchor)) wrong.push(`${file}: the link ${link} leads to no title of ${target}: correct it`);
  }
  // Old entries name files that are gone. The agents name files that git ignores.
  if (file === 'CHANGELOG.md' || file.startsWith('.claude/agents/')) continue;
  // The rules of the agents name options of git.
  if (!file.startsWith('.claude/')) for (const option of optionsIn(code)) if (!known.includes(option)) wrong.push(`${file}: ${option} is not an option of install.sh. Correct it, or write it after the command it belongs to`);
  for (const line of code) for (const [name] of line.matchAll(/(?<![\w./~$>\\-])(home|setup|docs|\.claude|\.github)\/[\w.*/-]*/g)) if (!exists(name)) wrong.push(`${file}: there is no ${name} in this repo: correct it`);
}

if (wrong.length) { console.error([...new Set(wrong)].join('\n')); process.exitCode = 1; }
