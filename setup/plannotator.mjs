// The program of plannotator, which its plugin cannot work without, and the skills that come with it.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { claudePlugins, home, marketplaceOf, pinOf, plannotatorCli, plannotatorHashes, plannotatorInstaller, slash, whereIs } from './merge.mjs';

const win = process.platform === 'win32', script = `${plannotatorInstaller}.${win ? 'ps1' : 'sh'}`;
export const PLUGIN = 'plannotator@plannotator', release = plannotatorCli;
// Where its installer puts it. On Windows it also adds this folder to the PATH of the person.
export const programFile = win ? `${slash(process.env.LOCALAPPDATA ?? path.join(home, 'AppData/Local'))}/plannotator/plannotator.exe` : `${home}/.local/bin/plannotator`;
// 'ready', 'offPath' when its hooks will not find it, or 'missing'. onPath: whether ~/.local/bin is on the PATH of the person: install.sh
// may have put it on the one of this run only.
export function programState(onPath) {
  const isThere = fs.existsSync(programFile), at = whereIs('plannotator');
  if (win) return at || isThere ? 'ready' : 'missing';
  if (at && (onPath || at !== programFile)) return 'ready';
  return isThere ? onPath ? 'ready' : 'offPath' : 'missing';
}
// What the person runs, in PowerShell on Windows.
export const command = win ? `& ([scriptblock]::Create((irm ${script}))) -Minimal -Version ${release}` : `curl -fsSL ${script} | bash -s -- --minimal --version ${release}`;
// The same in two steps, for this installer. Minimal: the program alone. Without it, plannotator's installer
// asks questions on the terminal and writes in the config of other tools.
export const download = file => ['curl', '-fsSL', '--connect-timeout', '30', '--max-time', '120', '-o', slash(file), script];
// Windows has its PowerShell there, also when the PATH does not say so.
const powershell = `${process.env.SystemRoot ?? 'C:/Windows'}/System32/WindowsPowerShell/v1.0/powershell.exe`;
export const start = file => (win ? [powershell, '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file, '-Minimal', '-NonInteractive', '-Version', release]
  : ['bash', file, '--minimal', '--non-interactive', '--version', release]);
export const scriptName = path.basename(script);
// For that script: what it checks before it puts the program there, on macOS and Linux, and no other address than the one of the release.
export const startEnv = { PLANNOTATOR_EXPECTED_SHA256: Object.entries(plannotatorHashes).map(([system, hash]) => `plannotator-${system}=${hash}`).join(' '), PLANNOTATOR_RELEASE_DOWNLOAD_URL: '',
  // Windows PowerShell does not find its own commands in the modules of PowerShell 7, when this installer runs from there.
  PSModulePath: undefined };
// Whether the program there is one of the release that this setup reviewed.
export const isReviewed = () => Object.values(plannotatorHashes).includes(crypto.createHash('sha256').update(fs.readFileSync(programFile)).digest('hex'));

// The skills that plannotator's own questions are about, and their folder in its repository. Those of "core" tell Claude to run the program,
// so the permissions of the person apply. TYPED: only the person starts it, since it reads the sessions of all projects.
const SKILLS = { 'plannotator-review': 'core', 'plannotator-annotate': 'core', 'plannotator-last': 'core', 'plannotator-compound': 'extra', 'plannotator-setup-goal': 'extra', 'plannotator-visual-explainer': 'extra' };
const TYPED = ['plannotator-compound'];
export const skillNames = Object.keys(SKILLS), callable = skillNames.filter(name => !TYPED.includes(name));
// Whether this path in the Claude dir is one of them, or in one.
export const isSkill = f => skillNames.includes(/^skills\/([^/]+)/.exec(f)?.[1]) && !f.split('/').includes('..') && !f.includes('\\');

const filesIn = (dir, at = '') => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? filesIn(`${dir}/${e.name}`, `${at}${e.name}/`) : e.isFile() && !/\.test\.\w+$/.test(e.name) && e.name !== '.DS_Store' ? [at + e.name] : []));
// All that the header of a skill may hold: anything else can give it a tool or a hook.
const HEADER = /^---\r?\n(?:name: .*\r?\n|disable-model-invocation: true\r?\n|description: .*\r?\n(?:[ \t].*\r?\n)*)+---\r?\n/;
// Whether a skill may run something by itself: by its header, by a command in its text, or by a file with a dot, such as .claude-plugin/plugin.json.
export const runsAlone = (text, files) => !HEADER.test(text) || /!`|```!/.test(text) || files.some(f => /(^|\/)\./.test(f));
// { files, left }: their files, by their path in the Claude dir: { data, mode }, and the names of the skills left out, which may run
// something by themselves. From the copy of plannotator's repository that Claude Code made at our commit.
export function skillFiles(claudeDir) {
  const from = marketplaceOf(PLUGIN), { onDisk, folder = `${claudeDir}/plugins/marketplaces/${from}` } = claudePlugins(claudeDir).source(from), files = new Map(), left = [];
  if (onDisk?.ref !== pinOf(from)) throw new Error('the source of its plugin is not at the commit of this setup');
  for (const [name, kind] of Object.entries(SKILLS)) {
    const dir = `${folder}/apps/skills/${kind}/${name}`, text = fs.readFileSync(`${dir}/SKILL.md`, 'utf8'), names = filesIn(dir);
    if (fs.lstatSync(dir).isSymbolicLink() || runsAlone(text, names)) { left.push(name); continue; }
    for (const f of names) files.set(`skills/${name}/${f}`, { data: fs.readFileSync(`${dir}/${f}`), mode: fs.statSync(`${dir}/${f}`).mode & 0o777 });
    // Without this line, Claude may start the skill by itself.
    if (callable.includes(name)) files.get(`skills/${name}/SKILL.md`).data = Buffer.from(text.replace(HEADER, header => header.replace(/^disable-model-invocation: true\r?\n/m, '')));
  }
  return { files, left };
}
