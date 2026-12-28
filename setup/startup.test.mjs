// Which lines put ~/.local/bin on the PATH, and that ours goes in and out without a change to the rest.
import assert from 'node:assert/strict';
import { home } from './merge.mjs';
import { pathLine, putsFolder, startupFile, withLine, withoutLine } from './startup.mjs';

const good = [pathLine, 'PATH=/x:~/.local/bin/:$PATH # mine', '  PATH="$PATH:${HOME}/.local/bin"', `PATH="${home}/.local/bin:$PATH"`, 'path=(\n  /x # a\n  $HOME/.local/bin\n  $path)', 'path+=(~/.local/bin)',
  '. "$HOME/.local/bin/env"', 'PATH="$PATH":~/.local/bin', 'PATH="/a b:$HOME/bin:$HOME/.local/bin"', 'case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) export PATH="$HOME/.local/bin:$PATH" ;; esac'];
const bad = ['', `# ${pathLine}`, 'x=1 # PATH=~/.local/bin', 'alias a="$HOME/.local/bin/a"', 'PATH="$HOME/.local/bin-old:$PATH"', 'PATH="$HOME/.local/bin/x:$PATH"', 'PATH="$PATH:~/.local/bin"', 'MANPATH=~/.local/bin', 'PATH=/x:$PATH && cd $HOME/.local/bin', 'export PATH="/x:$PATH" PIPX_BIN_DIR="$HOME/.local/bin"', '[[ ":$PATH:" == *":$HOME/.local/bin:"* ]]'];
for (const text of good) assert(putsFolder(`a=1\n${text}\n`), text);
for (const text of bad) assert(!putsFolder(`a=1\n${text}\n`), text);

const line = `${pathLine} # volchan-code\n`, bytes = text => Buffer.from(text, 'latin1'), rc = '.bashrc';
for (const text of ['', 'a\n', 'a', 'a\r\nb\r\n', 'a\r\nb', '\xe9\n\n', 'cat <<E\na\nE\n', 'if a; then\n  b\nfi']) {
  const { next, size } = withLine(rc, bytes(text));
  assert.equal(next.toString('latin1'), `${text}${/[^\n]$/.test(text) ? '\n' : ''}${line}`);
  assert.deepEqual(withoutLine(rc, next, size), { next: bytes(text) });
}
// Where it would be a part of something else, it does not go in.
for (const text of ['a \\\n', 'a \\', 'cat <<E\na\n', 'if a; then\n', "a='b\n", 'a() {\n', 'a=1\nfi\n']) assert.equal(withLine(rc, bytes(text)), undefined, text);
const left = (text, size) => withoutLine(rc, bytes(text), size).next?.toString('latin1');
assert.equal(left(`${line}a\nb\n`), 'a\nb\n');
assert.equal(left(`a\r\n${line.replace('\n', '\r\n')}b`), 'a\r\nb');
// What came after a last line without a newline needs the one we added.
assert.equal(left(`a\n${line}b\n`, 1), 'a\nb\n');
assert.equal(left(`a\nb\n${line}`, 1), 'a\nb\n');
for (const text of [pathLine, `# ${line}`, `  ${line}`, line.replace(':$PATH', ':/x:$PATH')]) assert.deepEqual(withoutLine(rc, bytes(`a\n${text}`)), { isChanged: true }, text);
// Alone in a block, the shell would refuse the file without it.
assert.deepEqual(withoutLine(rc, bytes(`if a; then\n${line}fi\n`)), { isChanged: true });
assert.deepEqual(withoutLine(rc, bytes('PATH=~/.local/bin:$PATH\n')), { isChanged: false });

// The systems that check.sh does not run on. An unknown shell has no file.
const on = (platform, shell) => { Object.defineProperty(process, 'platform', { value: platform }); process.env.SHELL = shell; return startupFile(); };
delete process.env.ZDOTDIR;
assert.deepEqual([on('linux', '/usr/bin/bash'), on('win32', '/usr/bin/bash'), on('linux', '/usr/bin/fish'), on('linux', '')], [`${home}/.bashrc`, undefined, undefined, undefined]);
