// The line that puts ~/.local/bin on the PATH of the person, in the startup file of their shell. install.mjs reads and writes that file.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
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
// What comes before it in the same value: no space nor end of a command, but between quotes.
const BEFORE = `(?:[^\\s"';&|]|"[^"\\n]*")*`;
const PUTS = new RegExp([`\\bPATH\\+?=${BEFORE}(?:~|(?:"[^"\\n]*)?${HOME})${BIN}${END}`, `\\bpath\\+?=\\((?:[^)"']*~|[^)]*${HOME})${BIN}${END}`, `(?:^|[\\s;&])(?:\\.|source)\\s+"?(?:~|${HOME})${BIN}/env\\b`].join('|'), 'm');
// Whether a line of this text, comments left out, puts the folder on the PATH.
export const putsFolder = text => PUTS.test(text.replace(/(^|\s)#.*$/gm, '$1'));

// Whether the shell of this file reads this text without an error. With -n it runs none of it.
const parses = (file, text) => spawnSync(path.basename(file).startsWith('.z') ? 'zsh' : 'bash', ['-fn'], { input: Buffer.from(text, 'latin1') }).status === 0;

// Byte for byte, whatever the encoding. size: how long the text was, when it had no newline at its end. Nothing when our line would not be a
// command there: after a \, or in a quote, a block or a heredoc left open, the only one where the shell also takes a lone ;;
export function withLine(file, data) {
  const text = data.toString('latin1'), isCut = !!text && !text.endsWith('\n'), next = `${text}${isCut ? '\n' : ''}${LINE}\n`;
  if (/\\\n?$/.test(text) || !parses(file, next) || parses(file, `${next};;\n`)) return undefined;
  return { next: Buffer.from(next, 'latin1'), ...(isCut && { size: text.length }) };
}
// { next: the text without our line, wherever it is now }, or { isChanged } when only a changed one is there, or when the shell would refuse the
// text without it, such as a block that holds nothing else.
export function withoutLine(file, data, size) {
  const all = data.toString('latin1'), lines = all.split(/(?<=\n)/), left = lines.filter(l => l.replace(/\r?\n$/, '') !== LINE), text = left.join('');
  if (left.length === lines.length) return { isChanged: lines.some(l => l.trimEnd().endsWith(MARK) || l.trim().startsWith(pathLine)) };
  if (!parses(file, text) && parses(file, all)) return { isChanged: true };
  // The newline that came with it goes too.
  return { next: Buffer.from(text.length - 1 === size && text.endsWith('\n') ? text.slice(0, -1) : text, 'latin1') };
}
