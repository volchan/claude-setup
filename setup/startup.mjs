// The line that puts ~/.local/bin on the PATH of the person, in the startup file of their shell. install.mjs reads and writes that file.
import fs from 'node:fs';
import path from 'node:path';
import { home, ID } from './merge.mjs';

export const pathLine = 'export PATH="$HOME/.local/bin:$PATH"';
const MARK = `# ${ID}`, LINE = `${pathLine} ${MARK}`;
const readable = file => { try { return fs.readFileSync(`${home}/${file}`, 'utf8'); } catch { return undefined; } };

// The file that a new terminal reads, for the login shell. Nothing for one that is not known here.
export function startupFile() {
  const { SHELL, ZDOTDIR } = process.env, shell = process.platform === 'win32' ? '' : path.basename(SHELL ?? '');
  if (shell === 'zsh') {
    if (ZDOTDIR) return path.isAbsolute(ZDOTDIR) ? `${ZDOTDIR.replace(/\/+$/, '')}/.zshrc` : undefined;
    // Set there without export, it does not reach us: ~/.zshrc could be a file that zsh never reads.
    return /^[^#\n]*\bZDOTDIR=/m.test(readable('.zshenv')) ? undefined : `${home}/.zshrc`;
  }
  if (shell !== 'bash') return undefined;
  if (process.platform !== 'darwin') return `${home}/.bashrc`;
  // Terminals of macOS open login shells: bash then reads the first of these only, so a new one would hide the next ones.
  return `${home}/${['.bash_profile', '.bash_login', '.profile'].find(f => readable(f) !== undefined) ?? '.bash_profile'}`;
}

// A quoted ~ is no folder for the shell. The last form is the file that uv's installer writes.
const HOME = `(?:\\$HOME|\\$\\{HOME\\}|${home.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})"?`, BIN = '/\\.local/bin', END = '/?(?![\\w./-])';
const PUTS = new RegExp([`\\bPATH\\+?=(?:[^\\n;"']*~|[^\\n;]*${HOME})${BIN}${END}`, `\\bpath\\+?=\\((?:[^)"']*~|[^)]*${HOME})${BIN}${END}`, `(?:^|[\\s;&])(?:\\.|source)\\s+"?(?:~|${HOME})${BIN}/env\\b`].join('|'), 'm');
// Whether a line of this text, comments left out, puts the folder on the PATH.
export const putsFolder = text => PUTS.test(text.replace(/(^|\s)#.*$/gm, '$1'));

// Byte for byte, whatever the encoding. size: how long the text was, when it had no newline at its end.
export function withLine(data) {
  const text = data.toString('latin1'), isCut = !!text && !text.endsWith('\n');
  return { next: Buffer.from(`${text}${isCut ? '\n' : ''}${LINE}\n`, 'latin1'), ...(isCut && { size: text.length }) };
}
// { next: the text without our line, wherever it is now }, or { isChanged } when only a changed one is there.
export function withoutLine(data, size) {
  const lines = data.toString('latin1').split(/(?<=\n)/), left = lines.filter(l => l.replace(/\r?\n$/, '') !== LINE), text = left.join('');
  if (left.length === lines.length) return { isChanged: lines.some(l => l.trimEnd().endsWith(MARK) || l.trim().startsWith(pathLine)) };
  // The newline that came with it goes too.
  return { next: Buffer.from(text.length - 1 === size && text.endsWith('\n') ? text.slice(0, -1) : text, 'latin1') };
}
