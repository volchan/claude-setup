// Run it with: node setup/windows.test.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { endsWithLine, inPowerShell, launchOf, profiles, runsShellHooks, stopTree, throughCmd, treeOf } from './windows.mjs';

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

// What is stopped with 10, a program of this one, 1. Each process: its id, its parent, when it was created.
const stopped = (...all) => treeOf(10, all.map(([pid, parent, created]) => ({ pid, parent, created })), 1);
const own = [[1, 5, 50], [10, 1, 100], [11, 10, 110], [12, 11, 120], [13, 10, 100]];
assert.deepEqual(stopped(...own, [20, 1, 130], [21, 20, 140]), [10, 11, 13, 12]);
// Older than its parent: a child of another program that had the same id, at any level. What it started stays too.
assert.deepEqual(stopped(...own, [30, 10, 40], [31, 30, 150], [32, 11, 105], [33, 32, 150]), [10, 11, 13, 12]);
// Ids given again can make a circle, or lead to this very program.
assert.deepEqual(stopped([10, 12, 100], [11, 10, 100], [12, 11, 100]), [10, 11, 12]);
assert.deepEqual(stopped([10, 1, 100], [1, 10, 110], [20, 1, 120]), [10]);
// From after now, 200: the clock was set back since, and it can be older than its parent.
assert.deepEqual(treeOf(10, [[10, 1, 100], [11, 10, 201], [12, 11, 150], [13, 10, 200]].map(([pid, parent, created]) => ({ pid, parent, created })), 1, 200), [10, 13]);
assert.deepEqual([stopped(), stopped([11, 10, 110]), treeOf(1, [{ pid: 1, parent: 0, created: 1 }], 1)], [[], [], []]);

// A program and one that it started, which holds its output open. With the list, both end. Without it, in 1 ms, only the first one is stopped, and `close`
// comes all the same. Elsewhere than on Windows, a program that prints a list: a good one, one without a time, one that was cut. The
// last one is in a folder that cannot be read.
const isAlive = pid => { try { return process.kill(pid, 0); } catch { return false; } };
const win = process.platform === 'win32', root = fs.mkdtempSync(path.join(os.tmpdir(), 'system ')), program = `${root}/System32/WindowsPowerShell/v1.0/powershell.exe`;
if (!win) { fs.mkdirSync(path.dirname(program), { recursive: true }); process.env.SystemRoot = root; }
const cases = win ? [[60000, true], [1, false]] : [[60000, true, 'echo "$1 1 100"; echo "$2 $1 110"'], [60000, false, 'echo "$1 1 "; echo "$2 $1 110"'], [60000, false, 'echo "$2 $1 110"; echo "$1 1 1"; exit 1'], [1, false, 'exec sleep 5'], [60000, false, 'exit 1', 0]];
try {
  for (const [limit, all, list, mode = 0o755] of cases) {
    const wait = 'setInterval(() => {}, 1000)', child = spawn(process.execPath, ['-e', `console.log(require('child_process').spawn(process.execPath, ['-e', '${wait}'], { stdio: 'inherit' }).pid); ${wait}`], { stdio: ['ignore', 'pipe', 'pipe'] });
    const other = await new Promise(resolve => child.stdout.once('data', data => resolve(Number(data)))), closed = new Promise(resolve => child.once('close', () => resolve(true)));
    try {
      if (list) fs.writeFileSync(program, `#!/bin/sh\nset -- ${child.pid} ${other}\n${list}\n`, { mode: 0o755 });
      if (!win) fs.chmodSync(`${root}/System32`, mode);
      const start = Date.now();
      stopTree(child, limit);
      // Its default limit has to be longer than this.
      if (win && all && process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `stopTree: ${Date.now() - start} ms\n`);
      assert(await Promise.race([closed, new Promise(resolve => setTimeout(resolve, 10000, false).unref())]), 'no close');
      for (let i = 0; all && isAlive(other) && i < 50; i++) await new Promise(resolve => setTimeout(resolve, 100));
      assert(!isAlive(child.pid), list);
      // On Windows, Node.js ends what it started when it ends itself.
      if (all || !win) assert.equal(isAlive(other), !all, list);
    } finally { child.kill(); if (isAlive(other)) process.kill(other); }
  }
} finally { if (!win) fs.chmodSync(`${root}/System32`, 0o755); fs.rmSync(root, { recursive: true }); }
