// Run with: node setup/download.test.mjs
import assert from 'node:assert/strict';
import { withDownload } from './download.mjs';
import { inPowerShell } from './windows.mjs';

const sh = 'curl -fsSL https://x/get.sh | sh', ps = '& ([scriptblock]::Create((irm https://x/get.ps1)))';
for (const [text, wanted, command = sh, version] of [
  ['run ./install.sh --undo, then ./install.sh again', 'run ./install.sh --undo, then ./install.sh again', ''],
  ['run ./install.sh --undo, then ./install.sh again', `run ${sh} -s -- --undo, then ${sh} again`],
  ['Usage: ./install.sh [options]', `Usage: ${sh} -s -- [options]`],
  ['git pull && ./install.sh --account work', `${sh} -s -- --account work`],
  ['git pull && ./install.sh', sh, sh, '0.9.0'],
  ['run git pull, then run ./install.sh again', `run ${sh} again`],
  ['./install.sh', `${sh} -s -- --version 0.9.0`, sh, '0.9.0'],
  ['./install.sh --undo', `${sh} -s -- --version 0.9.0 --undo`, sh, '0.9.0'],
  ['env -u CLAUDE_CONFIG_DIR ./install.sh', 'curl -fsSL https://x/get.sh | env -u CLAUDE_CONFIG_DIR sh'],
  ["to /a: CLAUDE_CONFIG_DIR='/O'\\''Brien $&/a b' ./install.sh --undo", "to /a: curl -fsSL https://x/get.sh | CLAUDE_CONFIG_DIR='/O'\\''Brien $&/a b' sh -s -- --undo"],
  ['./install.sh --undo', `${ps} --version 0.9.0 --undo`, ps, '0.9.0'],
  ['Made by install.sh', 'Made by install.sh'],
]) assert.equal(withDownload(text, command, version), wanted, text);
// As install.mjs does after get.ps1. The variable goes before the command there, and what is done once stays.
const told = text => inPowerShell(withDownload(text, ps, '0.9.0'), `${ps} --version 0.9.0`), once = told("git pull && CLAUDE_CONFIG_DIR='/a b' ./install.sh, env -u CLAUDE_CONFIG_DIR ./install.sh --undo");
assert.equal(once, `$env:CLAUDE_CONFIG_DIR='/a b'; ${ps}, $env:CLAUDE_CONFIG_DIR=$null; ${ps} --version 0.9.0 --undo`);
assert.equal(told(once), once);
console.log('download: ok');
