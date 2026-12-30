// Which lines put ~/.local/bin on the PATH, and that ours goes in and out without a change to the rest.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { home } from './merge.mjs';
import { asksUpdates, noticeLine, pathLine, putsFolder, startupFile, withLine, withNotice, withoutLine, withoutNotice } from './startup.mjs';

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
assert.equal(left(`a\r\n${line.trimEnd()}\r\nb`), 'a\r\nb');
// What came after a last line without a newline needs the one we added.
assert.equal(left(`a\n${line}b\n`, 1), 'a\nb\n');
assert.equal(left(`a\nb\n${line}`, 1), 'a\nb\n');
for (const text of [pathLine, `# ${line}`, `  ${line}`, line.replace(':$PATH', ':/x:$PATH')]) assert.deepEqual(withoutLine(rc, bytes(`a\n${text}`)), { isChanged: true }, text);
// Alone in a block, the shell would refuse the file without it.
assert.deepEqual(withoutLine(rc, bytes(`if a; then\n${line}fi\n`)), { isChanged: true });
assert.deepEqual(withoutLine(rc, bytes('PATH=~/.local/bin:$PATH\n')), { isChanged: false });

// The line that asks about a new version: beside the other one, neither takes the other away.
const notice = `${noticeLine(rc)}\n`, both = bytes(`a\n${line}${notice}`);
assert.deepEqual([withoutLine(rc, both).next, withoutNotice(rc, both).next], [bytes(`a\n${notice}`), bytes(`a\n${line}`)]);
assert.deepEqual([withoutLine(rc, bytes(notice)), withoutNotice(rc, bytes(line))], [{ isChanged: false }, { isChanged: false }]);
assert.deepEqual(withoutNotice(rc, bytes(`  ${notice}`)), { isChanged: true });
assert.deepEqual([notice, `  source "$HOME/.local/share/volchan-code/terminal.sh"`, `# ${notice}`, line].map(text => asksUpdates(bytes(text))), [true, true, false, false]);

// The profile of PowerShell, byte for byte in each encoding. Elsewhere than on Windows, a program that says that the line is the last one.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'profile ')), profile = 'x/Microsoft.PowerShell_profile.ps1', command = noticeLine(profile).replace(/ # volchan-code$/, '');
let program = 'powershell';
if (process.platform !== 'win32') { program = path.join(dir, 'powershell'); fs.writeFileSync(program, `#!/bin/sh\nprintf '%s\\r\\n' '${command}'\n`, { mode: 0o755 }); }
try {
  for (const [text, end] of [['', '\r\n'], ['$a = 1\r\n', '\r\n'], ['$a = 1', '\n'], ['$a = 1\r\n$b = 2', '\r\n'], ['$a = 1\n', '\n']]) {
    for (const [encoding, mark] of [['latin1', ''], ['utf8', '\ufeff'], ['utf16le', '\ufeff']]) {
      const data = Buffer.from(mark + text, encoding), { next, size } = withNotice(profile, data, program), isCut = text && !text.endsWith('\n');
      assert.deepEqual(next, Buffer.concat([data, Buffer.from(`${isCut ? end : ''}${noticeLine(profile)}${end}`, encoding)]), `${encoding}: ${text}`);
      assert(asksUpdates(next));
      assert.deepEqual(withoutNotice(profile, next, size), { next: data });
    }
  }
  // Signed, or in an encoding that we would damage: not touched.
  for (const data of [bytes('$a = 1\r\n# SIG # Begin signature block\r\n'), Buffer.from([0xfe, 0xff, 0, 0x61]), Buffer.from([0xff, 0xfe, 0x61])]) assert.equal(withNotice(profile, data, program), undefined);
} finally { fs.rmSync(dir, { recursive: true }); }

// The systems that check.sh does not run on. An unknown shell has no file.
const on = (platform, shell) => { Object.defineProperty(process, 'platform', { value: platform }); process.env.SHELL = shell; return startupFile(); };
delete process.env.ZDOTDIR;
assert.deepEqual([on('linux', '/usr/bin/bash'), on('win32', '/usr/bin/bash'), on('linux', '/usr/bin/fish'), on('linux', '')], [`${home}/.bashrc`, undefined, undefined, undefined]);
