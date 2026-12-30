// What Windows needs in its own way: how to start a program that npm installed, commands in the words of PowerShell, whether Git Bash is there.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { whereIs } from './merge.mjs';

const isFile = p => fs.statSync(p, { throwIfNoEntry: false })?.isFile() ?? false;

// How to start `file`, a path without its extension or with it: { program, args, env, verbatim }. Where a shell script is next to a real
// program, as npm makes them, the program is the one to start. Without one, and on other systems, bash starts it.
export function launchOf(file, args) {
  const real = process.platform === 'win32' && (/\.(exe|cmd)$/i.test(file) ? file : ['.exe', '.cmd'].map(end => file + end).find(isFile));
  if (!real) return { program: 'bash', args: ['-c', 'exec "$0" "$@"', file, ...args] };
  return /\.exe$/i.test(real) ? { program: real, args } : throughCmd(path.win32.normalize(real), args);
}
// Node.js refuses to start a .cmd, because of what cmd reads in the arguments. Here cmd only reads the name of a variable: it does not look
// for others in its value, and between quotes every other sign is text, there and in the .cmd. Only a quote could end them, or, for the
// program that the .cmd starts, a \ before it.
export function throughCmd(file, args) {
  const all = [file, ...args];
  if (all.some(text => /["\r\n]/.test(text))) throw new Error('a quote or a line break cannot be given to a .cmd');
  const env = { VOLCHAN_CODE_LINE: all.map(text => `"${text.replace(/\\+$/, '$&$&')}"`).join(' ') };
  // With / in its own path, cmd takes the rest of it for an option.
  return { program: `${process.env.SystemRoot ?? 'C:\\Windows'}\\System32\\cmd.exe`, args: ['/d', '/v:off', '/s', '/c', '"%VOLCHAN_CODE_LINE%"'], env, verbatim: true };
}

// The commands of a text, written for sh, as the person types them in PowerShell. starter: what stands for ./install.sh there. PowerShell 5.1
// has no &&.
export const inPowerShell = (text, starter) => text
  .replace(/\benv -u CLAUDE_CONFIG_DIR (?=\S)/g, () => '$env:CLAUDE_CONFIG_DIR=$null; ')
  .replace(/\bCLAUDE_CONFIG_DIR='((?:[^']|'\\'')*)' (?=\S)/g, (_, dir) => `$env:CLAUDE_CONFIG_DIR='${dir.replaceAll("'\\''", "''")}'; `)
  .replaceAll('git pull && ', 'git pull; ').replaceAll('./install.sh', () => starter);

// Whether hooks written for a Unix shell run: on Windows, Claude Code needs Git Bash for them, and looks for it here. MSYSTEM: this very run
// comes from there.
export function runsShellHooks() {
  if (process.platform !== 'win32') return true;
  const { CLAUDE_CODE_GIT_BASH_PATH: chosen, MSYSTEM, ProgramFiles } = process.env, git = whereIs('git');
  return !!MSYSTEM || [chosen, git && path.resolve(git, '../../bin/bash.exe'), ProgramFiles && `${ProgramFiles}/Git/bin/bash.exe`].some(f => f && isFile(f));
}

// Runs a line of PowerShell without the profile, and gives what it prints. Without a double quote in it: 5.1 and Node.js do not quote them alike.
// The policy of -ExecutionPolicy is for one run, and the modules of another PowerShell hide those of this one: both come from the variables.
function askPowerShell(program, script, more = {}) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(PSExecutionPolicyPreference|PSModulePath)$/i.test(name)));
  return spawnSync(program, ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', input: '', windowsHide: true, env: { ...env, ...more } }).stdout?.trim() ?? '';
}
// The profile of each PowerShell that is here, as that one names it: Documents can be anywhere. Not where the policy would refuse it: each window
// would then show an error. A profile on the network counts as downloaded. Windows has its own PowerShell, also when PATH does not name it.
const ownPowerShell = () => [`${process.env.SystemRoot ?? 'C:\\Windows'}/System32/WindowsPowerShell/v1.0/powershell.exe`].find(isFile);
export const profiles = () => [whereIs('powershell') ?? ownPowerShell(), whereIs('pwsh')].filter(Boolean).flatMap(program => {
  const file = Buffer.from(askPowerShell(program, "$far = $PROFILE -like '\\\\*' -or ([IO.DriveInfo]$PROFILE.Substring(0, 1)).DriveType -eq 'Network'; "
    + "if ([string](Get-ExecutionPolicy) -in $(if ($far) { 'Bypass' } else { 'RemoteSigned', 'Unrestricted', 'Bypass' })) { [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($PROFILE)) }"), 'base64').toString();
  return path.isAbsolute(file) ? [{ program, file: file.replaceAll('\\', '/') }] : [];
});
// Whether this PowerShell reads this profile without an error, with this line as its last command: not in a block, a text or a comment left open.
export function endsWithLine(program, data, line) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'volchan-code-')), file = path.join(dir, 'profile.ps1');
  try {
    fs.writeFileSync(file, data);
    return askPowerShell(program, '$e = $null; $all = [Management.Automation.Language.Parser]::ParseFile($env:VOLCHAN_CODE_FILE, [ref]$null, [ref]$e); if (-not $e) { $all.EndBlock.Statements[-1].Extent.Text }', { VOLCHAN_CODE_FILE: file }) === line;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
