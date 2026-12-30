// Run it with: node setup/windows.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { endsWithLine, inPowerShell, launchOf, profiles, runsShellHooks, throughCmd } from './windows.mjs';

const starter = '.\\install.ps1', told = text => inPowerShell(text, starter);
assert.equal(told('then run ./install.sh again'), 'then run .\\install.ps1 again');
assert.equal(told('git pull && ./install.sh --account work'), 'git pull; .\\install.ps1 --account work');
assert.equal(told('  ~/.claude: env -u CLAUDE_CONFIG_DIR ./install.sh'), '  ~/.claude: $env:CLAUDE_CONFIG_DIR=$null; .\\install.ps1');
assert.equal(told("run CLAUDE_CONFIG_DIR='C:/O'\\''Neil $x/.claude' ./install.sh --here, then"), "run $env:CLAUDE_CONFIG_DIR='C:/O''Neil $x/.claude'; .\\install.ps1 --here, then");
assert.equal(told("CLAUDE_CONFIG_DIR='C:/a' claude plugin uninstall x"), "$env:CLAUDE_CONFIG_DIR='C:/a'; claude plugin uninstall x");
assert.equal(told('note: CLAUDE_CONFIG_DIR is set, but --account wins'), 'note: CLAUDE_CONFIG_DIR is set, but --account wins');
// A text can go through it twice.
for (const text of ["CLAUDE_CONFIG_DIR='C:/a' ./install.sh", 'git pull && env -u CLAUDE_CONFIG_DIR ./install.sh']) assert.equal(told(told(text)), told(text));

assert.throws(() => throughCmd('C:\\npm\\claude.cmd', ['a" & calc "']));
assert.throws(() => throughCmd('C:\\npm\\claude.cmd', ['a\nb']));

const run = (file, args) => {
  const { program, args: all, env, verbatim } = launchOf(file, args);
  const { status, stdout } = spawnSync(program, all, { encoding: 'utf8', input: '', windowsVerbatimArguments: verbatim, env: { ...process.env, ...env } });
  return [status, stdout.trimEnd().split(/\r?\n/)];
};
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "win & (x) 100% ^ o'k é ! ")), file = path.join(dir, 'claude');
const nasty = ['plugin', 'a b', '%PATH%', '%OS', '^&|<>()!x!', "o'k", '', 'C:/Tom & Jerry/x', 'C:\\été x\\', '\\\\', 'owner/repo#0123', '--scope'];
try {
  fs.writeFileSync(file, '#!/bin/sh\nprintf "[%s]\\n" "$@"\nexit 7\n', { mode: 0o755 });
  if (process.platform === 'win32') {
    // The same as the ones that npm writes: a .cmd next to a script for sh, which must not be the one that runs.
    fs.writeFileSync(file, '#!/bin/sh\necho wrong\n');
    fs.writeFileSync(path.join(dir, 'show.js'), 'for (const a of process.argv.slice(2)) console.log(`[${a}]`); process.exit(7);');
    fs.writeFileSync(`${file}.cmd`, `@ECHO off\r\nSETLOCAL\r\nSET "dp0=%~dp0"\r\n"${process.execPath}" "%dp0%\\show.js"   %*\r\n`);
    assert.deepEqual(run(`${file}.cmd`, nasty), [7, nasty.map(a => `[${a}]`)]);
    assert.equal(launchOf(process.execPath.replace(/\.exe$/i, ''), []).program.toLowerCase(), process.execPath.toLowerCase());
    // Each PowerShell names its own profile. It says whether a line is a command there, the last one.
    for (const { program, file } of profiles()) assert.match(file, /^[A-Z]:\/.*\/(Windows)?PowerShell\/Microsoft\.PowerShell_profile\.ps1$/i, program);
    const says = text => endsWithLine('powershell', Buffer.from(text), '$b = 2');
    assert.deepEqual(['$a = 1\r\n$b = 2 # x\r\n', '$b = 2'].map(says), [true, true]);
    for (const text of ['if ($a) {\n$b = 2\n', 'if ($a) {\n$b = 2\n}', "@'\n$b = 2\n", '<#\n$b = 2\n', '$a = `\n$b = 2\n', '$b = 2\n$a = 1']) assert(!says(text), text);
  } else assert(runsShellHooks());
  assert.deepEqual(run(file, nasty), [7, nasty.map(a => `[${a}]`)]);
} finally { fs.rmSync(dir, { recursive: true }); }
