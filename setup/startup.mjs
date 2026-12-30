// Our lines in the startup file of the shell of the person: the one that puts ~/.local/bin on the PATH, and the one that asks about a newer version
// when a terminal opens. install.mjs reads and writes that file.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { home, ID, literal } from './merge.mjs';
import { endsWithLine } from './windows.mjs';

export const pathLine = 'export PATH="$HOME/.local/bin:$PATH"';
// Silent when the file is gone, also for sh, which can read ~/.profile: there, a file that is missing would end the shell.
export const terminalLine = `[ ! -f ~/.local/share/${ID}/terminal.sh ] || . ~/.local/share/${ID}/terminal.sh`;
// catch alone would leave an error in $Error.
const inProfile = `"$env:USERPROFILE\\.local\\share\\${ID}\\terminal.ps1"`;
export const profileLine = `try { if (Test-Path -LiteralPath ${inProfile}) { . ${inProfile} } } catch {}`;
const isProfile = file => /\.ps1$/i.test(file), lineFor = file => (isProfile(file) ? profileLine : terminalLine);
const MARK = `# ${ID}`, TERMINAL = new RegExp(`${ID}[/\\\\]terminal\\.(?:sh|ps1)`), marked = line => `${line} ${MARK}`;
// The one that asks, as the person can add it.
export const noticeLine = file => marked(lineFor(file));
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
const HOME = `(?:\\$HOME|\\$\\{HOME\\}|${literal(home)})"?`, BIN = '/\\.local/bin', END = '/?(?![\\w./-])';
// What comes before it in the same value: no space nor end of a command, but between quotes.
const BEFORE = `(?:[^\\s"';&|]|"[^"\\n]*")*`;
const PUTS = new RegExp([`\\bPATH\\+?=${BEFORE}(?:~|(?:"[^"\\n]*)?${HOME})${BIN}${END}`, `\\bpath\\+?=\\((?:[^)"']*~|[^)]*${HOME})${BIN}${END}`, `(?:^|[\\s;&])(?:\\.|source)\\s+"?(?:~|${HOME})${BIN}/env\\b`].join('|'), 'm');
// Whether a line of this text, comments left out, puts the folder on the PATH.
export const putsFolder = text => PUTS.test(text.replace(/(^|\s)#.*$/gm, '$1'));

// Whether the shell of this file reads this text without an error. With -n it runs none of it.
const parses = (file, text) => spawnSync(path.basename(file).startsWith('.z') ? 'zsh' : 'bash', ['-fn'], { input: Buffer.from(text, 'latin1') }).status === 0;

// Whether a line of this text, comments left out, asks about a newer version.
export const asksUpdates = data => decode(data).split('\n').some(l => TERMINAL.test(l) && !/^\s*#/.test(l));

// Byte for byte, whatever the encoding: a profile of PowerShell can be in UTF-16.
const BOM = /^(?:\ufeff|\xef\xbb\xbf)/;
const encodingOf = data => (data[0] === 0xff && data[1] === 0xfe ? 'utf16le' : 'latin1'), decode = data => data.toString(encodingOf(data));
// size: how long the text was, when it had no newline at its end. Nothing when our line would not be a command there: after a \, or in a quote, a
// block or a heredoc left open, the only one where the shell also takes a lone ;; nor in a profile that is signed. program: the PowerShell that
// reads this profile.
function added(file, data, line, program) {
  const encoding = encodingOf(data), text = decode(data), isPs = isProfile(file), isEmpty = !text.replace(BOM, ''), end = isPs && (isEmpty || /\r\n/.test(text)) ? '\r\n' : '\n';
  const isCut = !isEmpty && !text.endsWith('\n'), next = `${text}${isCut ? end : ''}${marked(line)}${end}`, bytes = Buffer.from(next, encoding);
  if (isPs ? !Buffer.from(text, encoding).equals(data) || /^# SIG # Begin/m.test(text) || (data[0] === 0xfe && data[1] === 0xff) || !endsWithLine(program, bytes, line)
    : /\\\n?$/.test(text) || !parses(file, next) || parses(file, `${next};;\n`)) return undefined;
  return { next: bytes, ...(isCut && { size: text.length }) };
}
export const withLine = (file, data) => added(file, data, pathLine);
export const withNotice = (file, data, program) => added(file, data, lineFor(file), program);
// { next: the text without our line, wherever it is now }, or { isChanged } when only a changed one is there, or when the shell would refuse the
// text without it, such as a block that holds nothing else. An empty block is fine for PowerShell.
function removed(file, data, size, line, isLike) {
  const encoding = encodingOf(data), all = decode(data), bom = BOM.exec(all)?.[0] ?? '', lines = all.slice(bom.length).split(/(?<=\n)/), left = lines.filter(l => l.replace(/\r?\n$/, '') !== marked(line)), text = bom + left.join('');
  if (left.length === lines.length) return { isChanged: lines.some(isLike) };
  if (!isProfile(file) && !parses(file, text) && parses(file, all)) return { isChanged: true };
  // The newline that came with it goes too.
  const end = /\r?\n$/.exec(text)?.[0] ?? '';
  return { next: Buffer.from(end && text.length - end.length === size ? text.slice(0, -end.length) : text, encoding) };
}
export const withoutLine = (file, data, size) => removed(file, data, size, pathLine, l => (l.trimEnd().endsWith(MARK) && !TERMINAL.test(l)) || l.trim().startsWith(pathLine));
export const withoutNotice = (file, data, size) => removed(file, data, size, lineFor(file), l => TERMINAL.test(l));
