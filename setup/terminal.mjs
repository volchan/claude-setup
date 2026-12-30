// What asks about a newer version when a terminal opens: a folder that all the accounts of this person share, and which startup files read it.
// home/hooks/volchan-terminal.mjs asks. install.mjs writes the files and the lines.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { home, ID } from './merge.mjs';
import { startupFile } from './startup.mjs';
import { profiles } from './windows.mjs';

const win = process.platform === 'win32', script = win ? 'terminal.ps1' : 'terminal.sh';
export const folder = `${home}/.local/share/${ID}`, recordFile = `${folder}/terminal.json`;
const dueFile = `${folder}/due`;
// The copies that a terminal runs: never those of a Claude dir, which could be deleted, then made again by someone else.
const setup = path.dirname(fileURLToPath(import.meta.url)), hooks = path.join(setup, '../home', 'hooks');
const copies = [path.join(setup, script), ...['terminal', 'new-version', 'new-version-notice', 'new-version-lookup'].map(name => path.join(hooks, `volchan-${name}.mjs`))];

// The startup files that could ask, { file, program: its PowerShell }. Git Bash on Windows has none: updates run in PowerShell there.
// fromPowerShell: it started this run.
export const startupFiles = fromPowerShell => (win ? (fromPowerShell ? profiles() : []) : [{ file: startupFile() }].filter(({ file }) => file));

// terminal.json: { accounts: [the Claude dirs that take part], wants: the answer of the person, once there is one,
//   lines: [{ file, size, made }]: as `path` in manifest.json, folders: [those this setup made] }. isThere: there is one.
export function readRecord() {
  let all = {};
  try { all = JSON.parse(fs.readFileSync(recordFile, 'utf8')) ?? {}; } catch {}
  const list = (value, isOne) => (Array.isArray(value) ? value.filter(isOne) : []), isText = value => typeof value === 'string';
  return { accounts: list(all.accounts, isText), wants: typeof all.wants === 'boolean' ? all.wants : undefined, lines: list(all.lines, l => isText(l?.file)), folders: list(all.folders, isText), isThere: fs.existsSync(folder) };
}
export const recordText = ({ accounts, wants, lines, folders }) => `${JSON.stringify({ accounts, wants, lines, folders }, null, 2)}\n`;

// The files of the folder that must change: [file, its next text]. isNew: another version is installed, or the accounts are not the same: what was
// due is not any more, so the next terminal looks again.
export function filesOf(record, isNew) {
  const all = [...copies.map(file => [`${folder}/${path.basename(file)}`, fs.readFileSync(file)]), [recordFile, Buffer.from(recordText(record))],
    ...(isNew || !fs.existsSync(dueFile) ? [[dueFile, Buffer.from('0 0\n')]] : [])];
  return all.filter(([file, next]) => { try { return !fs.readFileSync(file).equals(next); } catch { return true; } });
}
// The folders that these files need and that are not there, deepest first.
export function missingFolders(files) {
  const all = new Set();
  for (const file of files) for (let dir = path.posix.dirname(file); !fs.existsSync(dir) && dir !== path.posix.dirname(dir); dir = path.posix.dirname(dir)) all.add(dir);
  return [...all].sort((a, b) => b.length - a.length);
}
// Only our own files, and the folders that are empty then.
export function removeFolder({ folders }) {
  try { for (const f of fs.readdirSync(folder)) if (/^(terminal\.(sh|ps1|json)|volchan-[a-z-]+\.mjs|due|asked)(\.(\d+\.)?tmp)?$/.test(f)) fs.rmSync(`${folder}/${f}`, { force: true }); } catch {}
  for (const dir of [folder, ...folders]) try { fs.rmdirSync(dir); } catch {}
}
