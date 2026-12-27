// Self-check for the quota snapshot: node lib.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { withQuotaStamp, quotasFromEvent, sessionFile, contextLimit, vlen } from './lib.mjs';

assert.equal(contextLimit(355000, 87, null), 400000, 'derived from tokens and percentage, to 50k');
assert.equal(contextLimit(335100, 84, null), 400000);
assert.equal(contextLimit(45000, 11, null), null, 'too imprecise under 20%');
assert.equal(contextLimit(45000, 11, 400000), 400000, 'configured window wins');

assert.equal(sessionFile('../../etc/passwd'), null, 'session ids cannot escape the sessions dir');
assert.equal(sessionFile(undefined), null);
assert.match(sessionFile('80283396-bb60-400f'), /statusline-sessions[\\/]80283396-bb60-400f\.json$/);

const event = { type: 'rate_limit_event', rate_limit_info: { unifiedWindows: {
  five_hour: { utilization: 0.654, resetsAt: 1500 }, seven_day: { utilization: 0.85, resetsAt: 9000 } } } };
assert.deepEqual(quotasFromEvent(event), { five_hour: { used_percentage: 65, resets_at: 1500 }, seven_day: { used_percentage: 85, resets_at: 9000 } });
assert.equal(quotasFromEvent({ type: 'rate_limit_event', rate_limit_info: {} }), null);
assert.equal(quotasFromEvent(undefined), null);

const now = 1000;
const fresh = { session_id: 'a', rate_limits: { five_hour: { used_percentage: 40, resets_at: 2000 } } };
assert.deepEqual(withQuotaStamp(fresh, null, now), { ...fresh, captured_at: now, rate_limits_captured_at: now });

const prev = { rate_limits: { five_hour: { used_percentage: 40, resets_at: 2000 }, seven_day: { used_percentage: 70, resets_at: 900 } }, rate_limits_captured_at: 800 };
const kept = withQuotaStamp({ session_id: 'b' }, prev, now);
assert.deepEqual(kept.rate_limits, { five_hour: { used_percentage: 40, resets_at: 2000 } }, 'expired windows are dropped');
assert.equal(kept.rate_limits_captured_at, 800, 'carried quotas keep their own age');
assert.equal(kept.captured_at, now);

assert.equal(withQuotaStamp({ session_id: 'c' }, { rate_limits: { five_hour: { resets_at: 10 } } }, now).rate_limits, undefined, 'all windows reset: nothing carried');
assert.equal(withQuotaStamp({ session_id: 'd' }, null, now).rate_limits, undefined);

// The real entry point in a scratch config dir: the vendored parsers load (lib.mjs hides it when they do not)
// and everything written is private.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'statusline-'));
const transcript = path.join(dir, 'transcript.jsonl');
const use = (id, name, input) => ({ type: 'tool_use', id, name, input });
const turn = (...content) => JSON.stringify({ type: 'assistant', timestamp: new Date().toISOString(), message: { content } }) + '\n';
const render = () => {
  const env = { ...process.env, CLAUDE_CONFIG_DIR: dir, HOME: dir, USERPROFILE: dir, COLUMNS: '160' };
  delete env.HC_TERMINAL_ID; delete env.STATUSLINE_STATE;
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('./e-cadre.mjs', import.meta.url))],
    { env, encoding: 'utf8', input: JSON.stringify({ session_id: 'abc', transcript_path: transcript, cwd: dir }) });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};
const walk = p => fs.statSync(p).isDirectory() ? [p, ...fs.readdirSync(p).flatMap(f => walk(path.join(p, f)))] : [p];
const hud = path.join('plugins', 'claude-hud');
const written = () => ['statusline-input.json', 'statusline-sessions', path.join(hud, 'transcript-cache'), path.join(hud, 'config-cache')].flatMap(f => walk(path.join(dir, f)));
const assertPrivate = when => {
  if (process.platform === 'win32') return;
  for (const p of written()) {
    const st = fs.statSync(p);
    assert.equal(st.mode & 0o777, st.isDirectory() ? 0o700 : 0o600, `${when}: ${path.relative(dir, p)}`);
  }
  for (const p of ['.', 'plugins', hud]) assert.equal(fs.statSync(path.join(dir, p)).mode & 0o777, 0o755, `${when}: ${p} is shared, left alone`);
};
try {
  process.umask(0o022);
  fs.chmodSync(dir, 0o755);
  fs.writeFileSync(path.join(dir, 'CLAUDE.md'), 'a');
  fs.writeFileSync(transcript, turn(use('1', 'Bash', {}), use('2', 'Agent', { subagent_type: 'explorer', description: 'scan the repo' })));
  const out = render();
  assert.match(out, /Bash/, 'running tools are shown');
  assert.match(out, /explorer.*scan the repo/, 'background agents are shown');
  assert.match(out, /CLAUDE\.md/, 'config counts are shown');
  assert.ok(out.split('\n').every(l => vlen(l) === 160), 'every row fits the width, borders with nothing on the right too');
  assert.equal(written().filter(p => p.endsWith('.json')).length, 4, 'snapshot, session and both caches are written');
  assertPrivate('created');

  // Files left readable by an earlier version: fixed when rewritten.
  for (const p of written()) fs.chmodSync(p, fs.statSync(p).isDirectory() ? 0o755 : 0o644);
  fs.writeFileSync(path.join(dir, 'statusline-input.json.tmp'), '', { mode: 0o644 });
  fs.appendFileSync(transcript, turn(use('3', 'Read', {})));
  fs.appendFileSync(path.join(dir, 'CLAUDE.md'), 'b'.repeat(10));
  fs.writeFileSync(path.join(dir, 'settings.json'), '{}'); // the config cache is only rewritten when a config file changes
  render();
  assertPrivate('rewritten');
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
console.log('ok');
