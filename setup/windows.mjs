// What Windows needs in its own way: how to start a program that npm installed, commands in the words of PowerShell, whether Git Bash is there.
import fs from 'node:fs';
import path from 'node:path';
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
