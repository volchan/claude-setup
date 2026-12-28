// The program of plannotator, which its plugin cannot work without, and the skills that come with it.
import fs from 'node:fs';
import path from 'node:path';
import { home, plannotatorCli, plannotatorInstaller, slash } from './merge.mjs';

const win = process.platform === 'win32', script = `${plannotatorInstaller}.${win ? 'ps1' : 'sh'}`;
export const PLUGIN = 'plannotator@plannotator', release = plannotatorCli;
// Where its installer puts it. On Windows it also adds this folder to the PATH of the person.
export const programFile = win ? `${slash(process.env.LOCALAPPDATA ?? path.join(home, 'AppData/Local'))}/plannotator/plannotator.exe` : `${home}/.local/bin/plannotator`;
// For the startup file of a shell that does not have this folder on its PATH.
export const pathLine = 'export PATH="$HOME/.local/bin:$PATH"';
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

// The skills that plannotator's own questions are about, and their folder in its repository: "claude" has the variants for Claude Code.
const SKILLS = { 'plannotator-review': 'claude', 'plannotator-annotate': 'claude', 'plannotator-last': 'claude', 'plannotator-compound': 'extra', 'plannotator-setup-goal': 'extra', 'plannotator-visual-explainer': 'extra' };
export const skillNames = Object.keys(SKILLS);
// Whether this path in the Claude dir is one of them, or in one.
export const isSkill = f => skillNames.includes(/^skills\/([^/]+)/.exec(f)?.[1]) && !f.split('/').includes('..');

const filesIn = (dir, at = '') => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? filesIn(`${dir}/${e.name}`, `${at}${e.name}/`) : e.isFile() && !/\.test\.\w+$/.test(e.name) && e.name !== '.DS_Store' ? [at + e.name] : []));
// Claude may start the skill by itself without this line of its header.
const callable = text => text.replace(/^---\r?\n[\s\S]*?^---/m, header => header.replace(/^disable-model-invocation: true\r?\n/m, ''));
// Their files in this copy of plannotator's repository, by their path in the Claude dir: { data, mode }.
export function skillFiles(repository) {
  return new Map(Object.entries(SKILLS).flatMap(([name, folder]) => {
    const from = `${repository}/apps/skills/${folder}/${name}`;
    return filesIn(from).map(f => {
      const data = fs.readFileSync(`${from}/${f}`);
      return [`skills/${name}/${f}`, { data: f === 'SKILL.md' ? Buffer.from(callable(String(data))) : data, mode: fs.statSync(`${from}/${f}`).mode & 0o777 }];
    });
  }));
}
