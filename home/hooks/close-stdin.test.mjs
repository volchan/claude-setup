// Self-check for the stdin hook: node close-stdin.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stdin hook ')), file = path.join(root, 'env.sh'), LINE = 'exec </dev/null\n';
const hook = CLAUDE_ENV_FILE => {
  const env = { ...process.env, CLAUDE_ENV_FILE };
  if (CLAUDE_ENV_FILE === undefined) delete env.CLAUDE_ENV_FILE;
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('close-stdin.mjs', import.meta.url))], { env, encoding: 'utf8', input: '{}' });
  assert.deepEqual([r.status, r.stdout, r.stderr], [0, '', ''], 'silent, never an error');
};
// As Claude Code runs a command: the file, then the command, in one shell whose stdin stays open.
const claude = (shell, command) => new Promise(resolve => {
  const child = spawn(shell, ['-c', '. "$1" && eval "$2"', shell, file, command], { cwd: root }), timer = setTimeout(() => child.kill('SIGKILL'), 10000);
  let out = '';
  child.stdout.on('data', data => { out += data; });
  child.on('close', (code, signal) => { clearTimeout(timer); child.stdin.destroy(); resolve(signal ?? out); });
});

try {
  hook(undefined); hook(''); hook(path.join(root, 'missing', 'env.sh')); hook(root);
  assert.deepEqual(fs.readdirSync(root), []);
  hook(file); hook(file); assert.equal(fs.readFileSync(file, 'utf8'), LINE, 'once');
  fs.writeFileSync(file, 'export A=1'); hook(file); hook(file); assert.equal(fs.readFileSync(file, 'utf8'), `export A=1\n${LINE}`, 'after the lines of others');

  if (process.platform !== 'win32') for (const shell of ['sh', 'bash', 'zsh'].filter(s => !spawnSync(s, ['-c', ':']).error)) {
    const says = async (command, expected, why) => assert.equal(await claude(shell, command), expected, `${shell}: ${why}`);
    await says('cat <<E\nheredoc $A\nE\nread answer || echo no answer', 'heredoc 1\nno answer\n', 'a question ends');
    await says('echo piped | cat; cat < env.sh', `piped\nexport A=1\n${LINE}`, 'a pipe and a file still give their input');
  }
  console.log('stdin hook ok');
} finally { fs.rmSync(root, { recursive: true, force: true }); }
