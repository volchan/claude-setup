// Self-check for the design hook: node herdr-design-gate.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const hook = fileURLToPath(new URL('./herdr-design-gate.mjs', import.meta.url));
const run = input => { const r = spawnSync(process.execPath, [hook], { input, encoding: 'utf8' }); return [r.status, r.stdout, r.stderr]; };
const gate = (prompt, cwd = '/srv/game') => run(JSON.stringify({ cwd, tool_input: { prompt } }));
const GO = [0, '', ''], STOP = [2, '', 'Herdr UI work: the agent prompt must tell it to read ~/.config/herdr-app/DESIGN.md first and follow it.\n'];

for (const [expected, ...input] of [
  [STOP, 'Fix the button of the herdr modal'], [STOP, 'herdr:\r\nnew ICONS'], [STOP, 'l’icon de herdr'],
  [GO, 'Read ~/.config/herdr-app/DESIGN.md, then fix the herdr button'], [GO, 'Fix a typo in herdr'],
  [GO, 'herdr: build, buttons, my_ui, designé, éui'],
  [STOP, 'Fix the button in mods/revive', '/srv/.config/herdr-app'], [STOP, 'Fix the button in mods\\revive', 'C:\\Users\\a b\\herdr-setup'],
  [GO, 'Fix the button in src/mods/player.ts'], [GO, 'Fix the button in mods/revive, "cwd": "herd"'],
  [GO, 'Fix a typo in mods/revive', '/srv/.config/herdr-app'], [GO, 'Fix the button', '/srv/.config/herdr-app'],
]) assert.deepEqual(gate(...input), expected, JSON.stringify(input));
for (const broken of ['', '{', 'null', '3', '[]', '{}', '{"tool_input":null}', '{"tool_input":"herdr button"}', '{"tool_input":{"prompt":null}}', '{"tool_input":{"prompt":"herdr button"']) assert.deepEqual(run(broken), GO, broken);
console.log('ok');
