// The question about a newer version when a terminal opens. The startup file of the shell reads terminal.sh, or terminal.ps1, in the folder
// below, which starts the copy of this file next to it when the file "due" says that it is time:
//   node volchan-terminal.mjs look           in the background: the daily lookup, for a person who rarely starts Claude Code
//   node volchan-terminal.mjs ask            what the shell asks, at most once a day for all terminals and accounts: a line that says it, the
//                                            question, and what comes before a text that is no answer. In base64 for PowerShell
//   node volchan-terminal.mjs tell           the same without a question, with the command
//   node volchan-terminal.mjs update [shell] the answer was yes. shell: the PowerShell that runs the update
// Silent on any failure.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isatty } from 'node:tty';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { claim, DAY, installedVersion, isOff, lookUpInBackground, newerVersion, readJson, replace, savedFile } from './volchan-new-version.mjs';
import { textFor, updateCommand } from './volchan-new-version-notice.mjs';

const at = name => path.join(os.homedir(), '.local', 'share', 'volchan-code', name), seconds = () => Math.floor(Date.now() / 1000);
// terminal.json is the record of the installer: the Claude dirs with this setup are in it.
const accounts = () => { const all = readJson(at('terminal.json'))?.accounts; return Array.isArray(all) ? all.filter(dir => typeof dir === 'string' && isOwn(dir)) : []; };
// A folder that was deleted can be made again by someone else. On Windows, where anyone can make one in C:\, only those in the home count.
export function isOwn(dir, { win = process.platform === 'win32', home = os.homedir() } = {}) {
  if (win) { const inHome = path.win32.relative(home, dir); return !!inHome && !/^\.\.([\\/]|$)/.test(inHome) && !path.win32.isAbsolute(inHome); }
  try { return fs.statSync(dir).uid === process.getuid(); } catch { return false; }
}
// A terminal does not have the variables that settings.json gives to Claude Code.
const isActive = dir => !!installedVersion(dir) && !isOff() && !isOff(readJson(path.join(dir, 'settings.json'))?.env ?? {});
const outdated = () => accounts().filter(isActive).map(dir => ({ dir, ...newerVersion(dir) })).filter(a => a.latest);
const lastAsked = () => { try { return Number(fs.readFileSync(at('asked'), 'utf8')); } catch { return NaN; } };
const isRecent = (time, now) => Math.abs(now - time) < DAY;

// What the shell reads: when to look and when to ask, 0 for never.
// The file is there from the installer on, if at all.
export function refresh(now = seconds()) {
  if (!fs.existsSync(at('due'))) return;
  const looked = accounts().filter(isActive).map(dir => readJson(savedFile(dir))?.captured_at).filter(time => isRecent(time, now)), asked = lastAsked();
  const look = Math.min(now, ...looked) + DAY, ask = !outdated().length ? 0 : isRecent(asked, now) ? asked + DAY : now;
  replace(at('due'), `${look} ${ask}\n`);
}
function look() {
  for (const dir of accounts().filter(isActive)) lookUpInBackground(dir);
  refresh();
}

// A process: its parent, its terminal and its name.
function processOf(pid) {
  try {
    const [, name, rest] = /^\d+ \((.*)\) (.*)$/s.exec(fs.readFileSync(`/proc/${pid}/stat`, 'utf8')), [, parent, , , tty] = rest.split(' ');
    return { parent, tty, name };
  } catch {}
  const [, parent, tty, name] = /^\s*(\d+)\s+(\S+)\s+(.*?)\s*$/.exec(spawnSync('ps', ['-o', 'ppid=,tty=,comm=', '-p', `${pid}`], { encoding: 'utf8' }).stdout ?? '') ?? [];
  return { parent, tty, name };
}
// Whether the shell was started from another program of the same terminal, and not by its window. terminal.ps1 looks by itself.
function isNested() {
  if (process.platform === 'win32') return false;
  const shell = processOf(process.ppid), parent = processOf(shell.parent);
  return parent.tty !== undefined && parent.tty === shell.tty && !/(^|\/)login$/.test(parent.name);
}

const newest = all => all.map(a => a.latest).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).pop();
const short = dir => (dir.startsWith(os.homedir()) ? `~${dir.slice(os.homedir().length)}` : dir).replace(/\p{Cc}/gu, '');
const inPowerShell = process.platform === 'win32';
const TEXTS = {
  en: (latest, installed) => ({ says: `Volchan code v${latest} is available (you have ${installed('in')}).`, asks: 'Update? [y/N]', notRun: 'Not run:', how: 'To update, run:' }),
  fr: (latest, installed) => ({ says: `Volchan code v${latest} est disponible (tu as la ${installed('dans')}).`, asks: 'Mettre à jour ? [o/N]', notRun: 'Pas lancé :', how: 'Pour mettre à jour, lance :' }),
};
export const texts = all => textFor(all[0].dir, TEXTS)(newest(all), word => all.map(a => `v${a.installed}${all.length > 1 ? ` ${word} ${short(a.dir)}` : ''}`).join(', '));
// With the exit code of the installer: PowerShell gives its own.
export const updateFor = (dir, options) => updateCommand(dir, options) + (options?.win ?? inPowerShell ? '; exit $LASTEXITCODE' : '');

// What is newer, for the one terminal of the day that says it.
function toSay() {
  if (!isatty(0) || isNested()) return undefined;
  const now = seconds(), all = outdated();
  const isMine = all.length && claim(at('asked'), () => !isRecent(lastAsked(), now), () => replace(at('asked'), `${now}\n`));
  look();
  return isMine ? all : undefined;
}
function ask() {
  const all = toSay();
  if (!all) return;
  const { says, asks, notRun } = texts(all), lines = [says, asks, notRun].join('\n');
  console.log(inPowerShell ? Buffer.from(lines).toString('base64') : lines);
}
function tell() {
  const all = toSay();
  if (all) console.log([`${texts(all).says} ${texts(all).how}`, ...all.map(({ dir }) => `  ${updateCommand(dir)}`)].join('\n'));
}
function update(shell) {
  // Ctrl-C is for the installer, which says what it leaves.
  process.on('SIGINT', () => {});
  for (const { dir } of outdated()) {
    const [program, ...args] = inPowerShell ? [shell, '-NoProfile', '-Command'] : ['/bin/sh', '-c'];
    // As the installer does for several accounts: only a plugin that failed does not stop the next one.
    if ((spawnSync(program, [...args, updateFor(dir)], { stdio: 'inherit' }).status ?? 2) > 1) return;
  }
}

try {
  if (pathToFileURL(fs.realpathSync(process.argv[1])).href === import.meta.url) ({ look, ask, tell, update })[process.argv[2]]?.(process.argv[3]);
} catch {}
