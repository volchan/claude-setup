// Self-check for the quota snapshot: node lib.test.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { withQuotaStamp, creditOf, quotasFromEvent, quotasFromUsage, sessionFile, contextLimit, strip, vlen, cut, clip, short, link, accountName, PALETTES } from './lib.mjs';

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

assert.equal(link('https://a.b/c d\x1b\\#e', 'x'), '\x1b]8;;https://a.b/c%20d%1B/#e\x1b\\x\x1b]8;;\x1b\\', 'an address is encoded');
for (const url of ['http://a.b/', 'mailto:x', 'c d', '', undefined]) assert.equal(link(url, 'x'), 'x', `no link: ${url}`);

// Cells, not code points; a sign is never cut in the middle.
for (const [text, cells] of [['plain name', 10], ['Café', 4], ['Cafe\u0301', 4], ['日本語', 6], ['한글', 4], ['한글'.normalize('NFD'), 4], ['ゲ'.normalize('NFD'), 2], ['ＡＢ', 4], ['🎉', 2],
  ['👨\u200d👩\u200d👧', 2], ['🇫🇷', 2], ['👍🏽', 2], ['☝🏽', 2], ['❤\ufe0f', 2], ['❤', 1], ['1\ufe0f\u20e3', 2], ['a\u200bb', 2], ['का', 2], ['●○✓✗▲≈…─', 8], ['\x1b[31m漢\x1b[39m', 2]]) assert.equal(vlen(text), cells, JSON.stringify(text));
for (const [text, n, expected] of [['abcdef', 4, 'abc…'], ['abcd', 4, 'abcd'], ['abcd', 1, '…'], ['日本語テ', 8, '日本語テ'], ['日本語テ', 6, '日本…'], ['日本', 2, '…'], ['ab👨\u200d👩\u200d👧cd', 5, 'ab👨\u200d👩\u200d👧…'],
  ['ab👨\u200d👩\u200d👧cd', 4, 'ab…'], ['a🇫🇷🇫🇷', 4, 'a🇫🇷…'], ['Cafe\u0301 noir', 5, 'Cafe\u0301…']]) assert.equal(cut(text, n), expected, `${text} in ${n}`);
assert.equal(clip('\x1b[31mab漢\x1b[39mcd', 4), '\x1b[31mab\x1b[39m…', 'nothing follows a sign that does not fit, but the colours end');
assert.equal(clip('\x1b[31m漢字\x1b[39m', 3), '\x1b[31m漢\x1b[39m…');

for (const [text, n, expected] of [['aurora-shop', 11, 'aurora-shop'], ['aurora-shop', 10, 'aurora…'], ['feature/PAY-1432', 9, 'feature…'], ['.config', 4, '.co…'], ['aurora', 1, ''], ['日本 語', 5, '日本…'], ['日本語', 5, '日本…']]) assert.equal(short(text, n), expected, `${text} in ${n}`);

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

// The quotas of one model.
const iso = s => new Date(s * 1000).toISOString();
const answer = rate_limits => ({ type: 'control_response', response: { subtype: 'success', response: { rate_limits_available: !!rate_limits, rate_limits } } });
const week = { utilization: 70, resets_at: iso(9000) };
assert.deepEqual(quotasFromUsage(answer({ five_hour: { utilization: 78.4, resets_at: '1970-01-01T00:33:19.9+00:00' }, seven_day: week, model_scoped: [{ display_name: 'Fable', utilization: 90, resets_at: iso(9000) }] })),
  { five_hour: { used_percentage: 78, resets_at: 2000 }, seven_day: { used_percentage: 70, resets_at: 9000 }, model_scoped: [{ display_name: 'Fable', used_percentage: 90, resets_at: 9000 }] }, 'percentages and ISO dates');
assert.ok(!('model_scoped' in quotasFromUsage(answer({ seven_day: week }))), 'absent: nothing known');
assert.deepEqual(quotasFromUsage(answer({ seven_day: week, model_scoped: [] })).model_scoped, [], 'empty: the account has none');
for (const bad of [null, {}, 'x', { five_hour: 3, seven_day: { utilization: '70' } }]) assert.equal(quotasFromUsage(answer(bad)), null);
assert.equal(quotasFromUsage(undefined), null);

const fable = { display_name: 'Fable', used_percentage: 90, resets_at: 9000 };
const fetched = (model_scoped, at = 950) => ({ rate_limits: { ...prev.rate_limits, model_scoped }, rate_limits_captured_at: at, model_scoped_captured_at: at });
const both = withQuotaStamp(fresh, prev, now, fetched([fable]));
assert.deepEqual(both, { ...fresh, captured_at: now, rate_limits: { ...fresh.rate_limits, model_scoped: [fable] }, rate_limits_captured_at: now, model_scoped_captured_at: 950 }, 'added to new quotas, with its own time');
assert.deepEqual(withQuotaStamp(fresh, both, now + 1).rate_limits, both.rate_limits, 'new quotas do not erase it');
assert.equal(withQuotaStamp({}, prev, now, fetched([fable])).rate_limits_captured_at, 950, 'the last refresh wins over an older snapshot');
assert.equal(withQuotaStamp(fresh, both, now, fetched([{ ...fable, used_percentage: 20 }], 100)).rate_limits.model_scoped[0].used_percentage, 20, 'also after the clock was set back');
assert.deepEqual(withQuotaStamp(fresh, both, now, fetched([])), { ...fresh, captured_at: now, rate_limits_captured_at: now }, 'the account has none any more');
assert.equal(withQuotaStamp(fresh, both, 9001).rate_limits.model_scoped, undefined, 'dropped after its reset');
const odd = [null, 3, { display_name: 5, used_percentage: 1 }, { ...fable, used_percentage: '9' }, { ...fable, display_name: '\u200b\x07' }, { display_name: ' \x1b[31mFa\nb\u202ele漢' + 'x'.repeat(99), used_percentage: 900, resets_at: null }, ...Array(50).fill(fable)];
const cleaned = withQuotaStamp(fresh, null, now, fetched(odd)).rate_limits.model_scoped;
assert.deepEqual([cleaned[0], cleaned.length], [{ display_name: 'Fable' + 'x'.repeat(15), used_percentage: 100, resets_at: null }, 5], 'odd rows are dropped or cleaned');
for (const model_scoped of [undefined, 'Fable', {}, 7]) assert.ok(!('model_scoped' in withQuotaStamp(fresh, null, now, fetched(model_scoped)).rate_limits));

// The paid usage credits.
const extra = { is_enabled: true, monthly_limit: 12000, used_credits: 4250, utilization: 35.4, currency: 'EUR', decimal_places: 2, disabled_reason: null, spend_limit_reached: false, daily: null };
const paid = { is_enabled: true, used_credits: 4250, monthly_limit: 12000, currency: 'EUR', decimal_places: 2, spend_limit_reached: false };
assert.deepEqual(creditOf(extra), paid);
assert.deepEqual(creditOf(paid), paid, 'what is written can be read again');
for (const stop of [{ spend_limit_reached: true }, { disabled_reason: 'out_of_credits' }, { disabled_reason: 'org_level_disabled_until' }]) {
  const stopped = { ...paid, is_enabled: false, spend_limit_reached: true };
  assert.deepEqual(creditOf({ ...extra, is_enabled: false, ...stop }), stopped, 'stopped by a limit');
  assert.deepEqual(creditOf(stopped), stopped);
  assert.equal(creditOf({ ...extra, is_enabled: false, used_credits: 0, ...stop }), null, 'never used');
}
assert.equal(creditOf({ ...extra, is_enabled: false, disabled_reason: 'member_level_disabled' }), null, 'turned off');
for (const bad of [null, 3, 'x', [], {}, ...[{ is_enabled: false }, { is_enabled: 'true' }, { used_credits: null }, { used_credits: '4250' }, { used_credits: -1 }, { used_credits: Infinity }, { used_credits: 1e300 },
  { monthly_limit: undefined }, { monthly_limit: '12000' }, { monthly_limit: NaN }, { currency: null }, { currency: 'EURO' }, { currency: 'EU\x1b' }, { currency: 'EUR\n' }, { currency: ['EUR'] }, { currency: '€€€' },
  { decimal_places: undefined }, { decimal_places: -1 }, { decimal_places: 1.5 }, { decimal_places: 99 }].map(o => ({ ...extra, ...o }))]) assert.equal(creditOf(bad), null, JSON.stringify(bad));
const january = Date.UTC(2030, 0, 1) / 1000, credits = at => ({ extra_usage: extra, extra_usage_captured_at: at });
const stamped = withQuotaStamp(fresh, null, january + 700, credits(january + 200));
assert.deepEqual([stamped.extra_usage, stamped.extra_usage_captured_at, stamped.rate_limits], [paid, january + 200, fresh.rate_limits], 'beside the quotas, with its own time');
for (const [when, at] of [[january + 900, january + 200], [january + 100, january - 100], [january + 100, undefined], [january, january + 900]]) {
  assert.ok(!('extra_usage' in withQuotaStamp(fresh, stamped, when, credits(at))), `too old, of the month before, or without a time: ${when - at}`);
}

// Agents and tasks as read from a made-up transcript, in a scratch config dir: the parser writes its cache there.
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'statusline-'));
try {
  const file = path.join(scratch, 'session.jsonl');
  const ago = s => new Date(Date.now() - s * 1000).toISOString();
  const entry = (s, extra) => ({ timestamp: ago(s), ...extra });
  const call = (s, id, name, input = {}) => entry(s, { type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } });
  const reply = (s, id, toolUseResult, is_error) => entry(s, { type: 'user', toolUseResult,
    message: { content: [{ type: 'tool_result', tool_use_id: id, is_error }] } });
  const note = (task, id, status = 'completed') => `<task-notification>\n<task-id>${task}</task-id>\n<tool-use-id>${id}</tool-use-id>\n<status>${status}</status>\n</task-notification>`;
  const queued = (s, content) => entry(s, { type: 'queue-operation', operation: 'enqueue', content });
  const attached = (s, prompt) => entry(s, { type: 'attachment', attachment: { type: 'queued_command', commandMode: 'task-notification', prompt } });
  const delivered = (s, content) => entry(s, { type: 'user', origin: { kind: 'task-notification' }, message: { content } });
  const blob = (...entries) => ({ type: 'api-request-blob', message: { content: entries.flatMap(e => e.message.content) } });
  const launch = (s, id, agentId) => [call(s, id, 'Agent'), reply(s, id, { status: 'async_launched', agentId })];
  const parse = entries => {
    if (entries) fs.writeFileSync(file, entries.map(e => JSON.stringify(e) + '\n').join(''));
    const code = `const m = await import(${JSON.stringify(new URL('./hud/transcript.js', import.meta.url).href)});
      console.log(JSON.stringify(await m.parseTranscript(${JSON.stringify(file)})));`;
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', code],
      { env: { ...process.env, CLAUDE_CONFIG_DIR: scratch, HOME: scratch, USERPROFILE: scratch }, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  const states = entries => parse(entries).agents.map(a => a.status);

  const started = launch(60, 'c1', 'a1');
  assert.deepEqual(states(started), ['running'], 'an agent started in the background without run_in_background runs');
  for (const end of [queued(5, note('a1', 'c1')), attached(5, note('a1', 'c1')), delivered(5, note('a1', 'c1')), queued(5, note('a1', 'c1', 'failed'))]) {
    assert.deepEqual(states([...started, end]), ['completed'], 'its notification ends it');
  }
  assert.deepEqual(states([...started, queued(5, `quoting ${note('a1', 'c1')}`)]), ['running'], 'a quoted notification ends nothing');
  const typed = { type: 'queued_command', commandMode: 'prompt', prompt: note('a1', 'c1') };
  for (const pasted of [{ type: 'attachment', attachment: typed }, { type: 'user', origin: { kind: 'human' }, message: { content: note('a1', 'c1') } }]) {
    assert.deepEqual(states([...started, entry(5, pasted)]), ['running'], 'a pasted notification ends nothing');
  }
  const bare = '<task-notification>\n<task-id>a1</task-id>\n<status>completed</status>\n<result>' + note('b', 'x') + '</result>\n</task-notification>';
  assert.deepEqual(states([...started, queued(5, bare)]), ['completed'], 'tags quoted in the result of the agent are not read');
  assert.deepEqual(states([...started, call(10, 's', 'TaskStop'), reply(5, 's', { task_id: 'a1' })]), ['completed'], 'stopped');

  const ended = [...started, queued(50, note('a1', 'c1'))];
  const resumed = [...ended, call(40, 'm', 'SendMessage'), reply(40, 'm', { success: true, resumedAgentId: 'a1' })];
  assert.deepEqual(states(resumed), ['running'], 'resumed by SendMessage');
  assert.deepEqual(states([...resumed, attached(30, note('a1', 'c1'))]), ['running'], 'a late copy of the earlier end is ignored');
  assert.deepEqual(states([...resumed, queued(20, note('a1', 'm'))]), ['completed'], 'the resumed run ends');
  assert.deepEqual(states([...resumed, queued(20, note('a1', 'm')), blob(resumed.at(-1))]), ['completed'], 'a repeated result resumes nothing');

  const old = [call(60, 'o', 'Agent', { run_in_background: true }), reply(60, 'o', undefined)];
  assert.deepEqual(states(old), ['running'], 'run_in_background, as older versions record it');
  assert.deepEqual(states([...old, queued(5, note('t', 'o'))]), ['completed']);
  assert.deepEqual(states([old[0], reply(60, 'o', 'Error', true)]), ['completed'], 'a launch that failed');

  assert.deepEqual(states(launch(74 * 60, 'c1', 'a1')), ['running'], 'a long silence is not an end');
  assert.deepEqual(states(launch(3 * 3600, 'c1', 'a1')), [], 'silent for too long: its session is gone');
  const written = path.join(scratch, 'session', 'subagents', 'agent-a1.jsonl');
  fs.mkdirSync(path.dirname(written), { recursive: true });
  fs.writeFileSync(written, '');
  assert.deepEqual(states(launch(3 * 3600, 'c1', '/../agent-a1')), [], 'an id is not a path');
  assert.deepEqual(states(launch(3 * 3600, 'c1', 'a1')), ['running'], 'long but still writing');
  fs.utimesSync(written, 1, 1);
  assert.deepEqual(states(), [], 'then silent, with the transcript unchanged and read from the cache');

  const read = call(30, 'r', 'Read'), created = call(30, 'k', 'TaskCreate', { subject: 'one' });
  const again = parse([read, created, reply(20, 'r'), reply(20, 'k'), blob(read, created)]);
  assert.deepEqual([again.tools.map(t => t.status), again.todos.length], [['completed'], 1], 'a call repeated after its result stays finished');

  // Only \n ends a line: not U+2028 and U+2029, which JSON leaves as they are, nor a lone \r. Lines longer than a chunk, \r\n, no last \n.
  const named = (id, description) => JSON.stringify(call(20, id, 'Agent', { description }));
  fs.writeFileSync(file, [named('u', 'a\u2028b\u2029c'), named('r', 'd').replace(',', ',\r'), named('l', 'é'.repeat(2e5)), named('e', 'last')].join('\r\n'));
  assert.deepEqual(parse().agents.map(a => a.description.slice(0, 5)), ['a\u2028b\u2029c', 'd', 'ééééé', 'last']);
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}

// The real entry point in a scratch config dir: the vendored parser loads (lib.mjs hides it when it does not)
// and everything written is private.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'statusline-'));
const at = s => Math.floor(Date.now() / 1000) + s, soon = at;
const until = async (what, test) => { for (let i = 0; !test(); i++) { assert.ok(i < 200, what); await new Promise(r => setTimeout(r, 50)); } };
const say = value => `echo '${JSON.stringify(value)}'`;
const limits = { five_hour: { used_percentage: 78, resets_at: at(3600) }, seven_day: { used_percentage: 70, resets_at: at(86400) } };
const usage = (model_scoped, extra_usage) => answer({ five_hour: { utilization: 60, resets_at: iso(at(3600)) }, seven_day: { utilization: 70, resets_at: iso(limits.seven_day.resets_at) }, model_scoped, extra_usage });
const row = [{ display_name: 'Fable', utilization: 90, resets_at: iso(limits.seven_day.resets_at) }];
const transcript = path.join(dir, 'transcript.jsonl');
const use = (id, name, input) => ({ type: 'tool_use', id, name, input });
const turn = (...content) => JSON.stringify({ type: 'assistant', timestamp: new Date().toISOString(), message: { content } }) + '\n';
const environment = { ...process.env, CLAUDE_CONFIG_DIR: dir, HOME: dir, USERPROFILE: dir, CLAUDE_CODE_SESSION_ID: 'abc' };
delete environment.HC_TERMINAL_ID; delete environment.STATUSLINE_STATE; delete environment.STATUSLINE_REFRESH; delete environment.CLAUDE_PROJECT_DIR; delete environment.COLORFGBG;
const start = (script, columns, input, ...args) => spawnSync(process.execPath, [fileURLToPath(new URL(script, import.meta.url)), ...args],
  { env: { ...environment, COLUMNS: String(columns) }, encoding: 'utf8', input: JSON.stringify(input) });
const render = (extra = {}, columns = 160) => {
  const r = start('./e-cadre.mjs', columns, { session_id: 'abc', transcript_path: transcript, cwd: dir, ...extra });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};
const walk = p => fs.statSync(p).isDirectory() ? [p, ...fs.readdirSync(p).flatMap(f => walk(path.join(p, f)))] : [p];
const hud = path.join('plugins', 'claude-hud');
const written = () => ['statusline-input.json', 'statusline-sessions', path.join(hud, 'transcript-cache')].flatMap(f => walk(path.join(dir, f)));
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
  fs.writeFileSync(transcript, turn(use('1', 'Bash', {}), use('2', 'Agent', { subagent_type: 'explorer', description: 'scan the repo' })));
  const out = render();
  assert.match(strip(out), /● explorer/, 'agents that run are shown');
  assert.doesNotMatch(strip(out), /Bash|scan the repo/);
  assert.ok(out.split('\n').every(l => vlen(l) === 156), 'every row fits the width, borders with nothing on the right too');
  // caveman 4 writes one mode per session, and a copy of the last one set in any session.
  const shared = path.join(dir, '.caveman-active'), own = path.join(dir, '.caveman-sessions', 'abc.mode');
  fs.mkdirSync(path.dirname(own));
  for (const [last, mine, badge] of [['caveman', null, '[CAVEMAN]'], ['full', null, '[CAVEMAN]'], [null, 'caveman', '[CAVEMAN]'], ['caveman', 'ultracave', '[ULTRACAVE]'],
    ['caveman', 'megacave', '[MEGACAVE]'], ['caveman', 'commit', '[CAVEMAN:COMMIT]'], ['caveman', 'off', undefined], ['constructor', null, undefined], [null, null, undefined]]) {
    for (const [file, mode] of [[shared, last], [own, mine]]) mode ? fs.writeFileSync(file, mode) : fs.rmSync(file, { force: true });
    assert.equal(render().match(/\[[A-Z:]*CAVE[A-Z:]*\]/)?.[0], badge, `shared ${last}, session ${mine}`);
  }
  // caveman 4 leaves the savings file of older versions alone: its number is old.
  const savings = path.join(dir, '.caveman-statusline-suffix');
  fs.writeFileSync(shared, 'caveman'); fs.writeFileSync(savings, '12k saved');
  assert.doesNotMatch(render(), /12k saved/, 'no savings suffix');
  fs.rmSync(shared); fs.rmSync(savings);

  // ponytail keeps a mode per project, and a shared file with the last mode of any project.
  const one = path.join(dir, 'one'), last = path.join(dir, '.ponytail-active'), modes = path.join(dir, 'ponytail-modes');
  const settings = [path.join(dir, 'settings.json'), path.join(one, '.claude', 'settings.json'), path.join(one, '.claude', 'settings.local.json')];
  const put = (f, data) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
  const enabled = on => JSON.stringify({ enabledPlugins: { 'ponytail@ponytail': on } });
  const pony = project => render(project && { workspace: { project_dir: project } }).match(/\[PONY[A-Z:]*\]/)?.[0];
  put(last, 'full'); put(settings[0], enabled(true));
  assert.equal(pony(), '[PONYTAIL]', 'no project: the shared file');
  assert.equal(pony(one), undefined, 'off in this project, whatever another one set');
  put(path.join(modes, crypto.createHash('sha256').update(path.normalize(one)).digest('hex')), 'ultra');
  assert.equal(pony(one), '[PONYTAIL:ULTRA]', 'the mode of this project');
  environment.CLAUDE_PROJECT_DIR = one;
  assert.equal(pony(path.join(dir, 'two')), '[PONYTAIL:ULTRA]', 'after /cd, ponytail keeps the project of the start');
  delete environment.CLAUDE_PROJECT_DIR;
  // Shown only while the plugin is enabled: ponytail leaves its files behind. User, project, then local settings.
  for (const [user, shared, local, badge] of [[null, null, null, false], ['{}', null, null, false], [enabled(false), null, null, false],
    [enabled(true), null, null, true], [enabled(true), enabled(false), null, false], [enabled(true), '{}', null, true], [null, enabled(true), null, true],
    [enabled(true), null, enabled(false), false], [enabled(false), enabled(false), enabled(true), true], [enabled(true), 'broken', 'null', true],
    ['\ufeff' + enabled(true), null, null, true], [JSON.stringify({ enabledPlugins: { 'caveman@caveman': true } }), null, null, false]]) {
    [user, shared, local].forEach((data, i) => data === null ? fs.rmSync(settings[i], { force: true }) : put(settings[i], data));
    assert.equal(pony(one), badge ? '[PONYTAIL:ULTRA]' : undefined, `user ${user}, project ${shared}, local ${local}`);
  }
  for (const f of [one, last, modes, settings[0]]) fs.rmSync(f, { recursive: true, force: true });
  // Claude Code cuts a row that is not 4 columns narrower than the terminal.
  for (const [columns, cells] of [[40, 40], [80, 76], [100, 96], ['', 116], [0, 40], ['odd', 40], ['Infinity', 40]]) {
    assert.ok(render({}, columns).split('\n').every(l => vlen(l) === cells), `COLUMNS=${columns}`);
  }
  if (process.platform !== 'win32') {
    const wrapped = spawnSync('bash', [fileURLToPath(new URL('./statusline.sh', import.meta.url))], { env: { ...environment, COLUMNS: '100' }, encoding: 'utf8', input: JSON.stringify({ cwd: dir }) });
    assert.ok(wrapped.stdout && wrapped.stdout.split('\n').every(l => vlen(l) === 96), `the margin counts once: ${wrapped.stdout}${wrapped.stderr}`);
  }
  assert.equal(written().filter(p => p.endsWith('.json')).length, 3, 'snapshot, session and cache are written');
  assertPrivate('created');
  assert.ok(!fs.existsSync(path.join(dir, hud, 'config-cache')), 'a folder of an older version is not made again');

  // Files left readable by an earlier version: fixed when rewritten.
  for (const p of written()) fs.chmodSync(p, fs.statSync(p).isDirectory() ? 0o755 : 0o644);
  fs.appendFileSync(transcript, turn(use('3', 'Read', {})));
  const older = path.join(dir, hud, 'config-cache');
  fs.mkdirSync(older); fs.chmodSync(older, 0o755);
  render();
  assertPrivate('rewritten');
  if (process.platform !== 'win32') assert.equal(fs.statSync(older).mode & 0o777, 0o700, 'the cache of an older version too');

  // Names and texts, from the input or the transcript, new or read from its cache: plain text on one row.
  // Each line: how many places show the value, the input, the transcript.
  const places = v => [
    [6, { model: { display_name: v }, effort: v, output_style: { name: v }, agent: { name: v }, cwd: path.join(dir, v) }, turn(use('1', 'Agent', { subagent_type: v }))],
    [3, { model: { id: v }, effort: { level: v }, workspace: { current_dir: path.join(dir, v) } }, turn(use('1', v, {}))],
  ];
  const drawn = path.join(dir, 'drawn.jsonl');
  const shows = (value, text) => {
    for (const [count, input, entries] of places(value)) {
      fs.writeFileSync(drawn, entries);
      for (const from of ['new', 'cache']) {
        const out = render({ transcript_path: drawn, ...input }, 1000), rows = out.split('\n'), what = `${from}: ${JSON.stringify(out)}`;
        assert.equal(strip(out).split(text).length - 1, count, what);
        assert.doesNotMatch(strip(out).replaceAll('\n', ''), /[\p{Cc}\u200b\u202a-\u202e\u2066-\u2069]/u, what);
        assert.ok(rows.length === 5 && rows.every(l => vlen(l) === 996), what);
        assert.deepEqual([...out.matchAll(/\x1b\]8;;([^\x1b]+)/g)].map(m => m[1]), [pathToFileURL(input.cwd ?? input.workspace?.current_dir ?? dir).href], what);
      }
    }
  };
  shows('a\x1bb\x07\x9bc\r\n\td\u202ee\u200b\u200df\u{e0041}g', 'abc defg');
  shows('\x1b[31ma\x00c\u2028d\u2066e\ufeff\x7f', 'ac de');
  for (const name of ['Café déjà', 'Cafe\u0301', '日本語 プロジェクト', '👩\u200d💻 ❤\ufe0f', '🏴\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}', 'می\u200cخواهم', 'क्\u200dष', 'a b #1 100% & c']) shows(name, name);
  // Not text, or not a known mode: the rows are drawn all the same.
  for (const v of [5, {}, null, true]) {
    fs.writeFileSync(drawn, turn(use('1', 'x', { permissionMode: 'constructor' }), use('2', 'Agent', { subagent_type: v }), use('3', 'TodoWrite', { todos: [{ content: v, status: 'in_progress' }] })));
    assert.equal(render({ transcript_path: drawn, effort: { level: v }, agent: { name: v } }).split('\n').length, 5, JSON.stringify(v));
  }

  // Wide names: every row still fits, at each width.
  const wide = '日本語のセッション名前テスト 👨\u200d👩\u200d👧🇫🇷👍🏽❤\ufe0f '.repeat(3);
  fs.writeFileSync(drawn, turn(use('1', 'Read', { file_path: '/x/' + wide }), use('2', wide, {}), use('3', 'Agent', { subagent_type: wide, description: wide }), use('4', 'TodoWrite', { todos: [{ content: wide, status: 'in_progress' }] })));
  for (const columns of [40, 80, 100, 160]) {
    const out = render({ transcript_path: drawn, agent: { name: wide }, output_style: { name: wide }, cwd: path.join(dir, wide.slice(0, 40)), model: { display_name: wide } }, columns);
    assert.ok(out.split('\n').length === 5 && out.split('\n').every(l => vlen(l) === Math.max(40, columns - 4)), `${columns} columns:\n${strip(out)}`);
  }

  // A stand-in for claude where it is looked for first, so that the real one never runs. Windows only starts real programs:
  // there it always fails.
  const windows = process.platform === 'win32', bin = path.join(dir, '.local', 'bin'), stub = path.join(bin, windows ? 'claude.exe' : 'claude');
  const sessions = path.join(dir, 'statusline-sessions'), calls = path.join(dir, 'calls');
  // Windows: a refresh started earlier may still hold the file.
  const rewrite = (file, data) => {
    for (let i = 0; ; i++) try { return fs.writeFileSync(file, data, { mode: 0o755 }); } catch (e) {
      if (i === 100 || !['EBUSY', 'EPERM'].includes(e.code)) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  };
  const claude = body => rewrite(stub, `#!/bin/sh\ncase "$*" in *haiku*) kind=haiku ;; *) kind="usage $STATUSLINE_REFRESH $CLAUDE_CONFIG_DIR $(pwd -P) $(cat)" ;; esac\necho "$kind" >> "${calls}"\n${body}\n`);
  const json = f => { try { return JSON.parse(fs.readFileSync(path.join(sessions, f), 'utf8')); } catch { return null; } };
  const lines = () => { try { return fs.readFileSync(calls, 'utf8').trim().split('\n'); } catch { return []; } };
  fs.mkdirSync(bin, { recursive: true });
  claude(say(usage(row)));
  render();
  assert.equal(json('refresh.json'), null, 'no quotas in the input: no refresh');
  environment.STATUSLINE_REFRESH = '1';
  render({ rate_limits: limits });
  delete environment.STATUSLINE_REFRESH;
  assert.equal(json('refresh.json'), null, 'a refresh does not start another');
  const plain = render({ rate_limits: limits });
  assert.ok(json('refresh.json').captured_at, 'the refresh is claimed');
  if (!windows) {
    await until('the refresh ends', () => json('quotas.json'));
    assert.deepEqual(lines(), [`usage 1 ${dir} ${fs.realpathSync(dir)} {"type":"control_request","request_id":"usage","request":{"subtype":"get_usage","skip_behaviors":true}}`], 'the same Claude dir, not in the current folder, and marked as a refresh');
  } else fs.writeFileSync(path.join(sessions, 'quotas.json'), JSON.stringify({ rate_limits: { model_scoped: quotasFromUsage(usage(row)).model_scoped }, model_scoped_captured_at: at(0) }));

  const shown = render({ rate_limits: limits });
  assert.match(strip(shown), /7d +●+·* +70% \S+ \d+:\d\d +│\n.*Fable ●+·* +90% \S+ \d+:\d\d +│/, 'under the weekly quota');
  assert.equal(json('abc.json').rate_limits.model_scoped[0].display_name, 'Fable');
  assert.ok(json('abc.json').model_scoped_captured_at, 'the snapshot has its time');
  assert.equal(shown.split('\n').length, plain.split('\n').length, 'the height does not change');
  for (const columns of [44, 80, 100]) {
    const out = strip(render({ rate_limits: limits, context_window: { used_percentage: 40 } }, columns)).split('\n');
    assert.ok(out.length === 5 && out.every(l => vlen(l) === columns - 4) && /Fable .*90%/.test(out[2]), `${columns} columns:\n${out.join('\n')}`);
  }

  // A lock left by a killed process, from before the clock was set back.
  const lock = path.join(sessions, 'refresh.lock');
  fs.writeFileSync(path.join(sessions, 'refresh.json'), JSON.stringify({ captured_at: at(-301) }));
  fs.writeFileSync(lock, ''); fs.utimesSync(lock, at(9000), at(9000));
  render({ rate_limits: limits });
  assert.ok(!fs.existsSync(lock), 'the old lock goes');

  // Six sessions at once, 5 minutes later: one refresh, even though it fails. Then none for 5 minutes.
  claude('exit 1');
  if (!windows) fs.rmSync(calls);
  fs.writeFileSync(path.join(sessions, 'refresh.json'), JSON.stringify({ captured_at: at(-301) }));
  await Promise.all(Array.from({ length: 6 }, () => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [fileURLToPath(new URL('./e-cadre.mjs', import.meta.url))], { env: environment, stdio: ['pipe', 'ignore', 'ignore'] }).on('error', reject).on('exit', resolve);
    child.stdin.end(JSON.stringify({ session_id: 'abc', rate_limits: limits }));
  })));
  // Windows can refuse to replace a file that another process reads: the next render claims it.
  await until('the refresh is claimed', () => json('refresh.json').captured_at > at(-60) || !render({ rate_limits: limits }));
  assert.ok(!fs.existsSync(lock), 'no lock left');
  if (!windows) {
    await until('the failed refresh ends', () => lines().length);
    render({ rate_limits: limits });
    await new Promise(r => setTimeout(r, 300));
    assert.equal(lines().length, 1, 'one refresh');
  }
  assert.ok(json('abc.json').rate_limits.model_scoped, 'a failure keeps the last value');
  assert.deepEqual(fs.readdirSync(sessions).filter(f => f.endsWith('.tmp')), [], 'no temp file left');
  assertPrivate('refreshed');

  // By hand: get_usage, else Haiku, which leaves the quota of the model with its own time.
  const byHand = () => { const r = start('./refresh-usage.mjs', 80); return { status: r.status, out: JSON.parse(r.stdout) }; };
  if (!windows) {
    claude(say(usage([{ ...row[0], utilization: 95 }], extra)));
    const { status, out } = byHand();
    assert.deepEqual([status, out.rate_limits.five_hour.used_percentage, out.rate_limits.model_scoped[0].used_percentage], [0, 60, 95]);
    assert.ok(out.rate_limits_captured_at && out.model_scoped_captured_at && 'context' in out);
    assert.deepEqual([out.extra_usage, json('quotas.json').extra_usage], [paid, paid], 'the credits too');
    const old = { ...json('quotas.json'), model_scoped_captured_at: at(-600), extra_usage_captured_at: at(-900) };
    fs.writeFileSync(path.join(sessions, 'quotas.json'), JSON.stringify(old));
    fs.rmSync(path.join(dir, 'statusline-input.json')); fs.rmSync(calls);
    const haiku = { type: 'rate_limit_event', rate_limit_info: { unifiedWindows: { five_hour: { utilization: 0.5, resetsAt: at(3600) } } } };
    claude(`[ "$kind" = haiku ] && ${say(haiku)}`);
    const second = byHand();
    assert.deepEqual([second.status, second.out.rate_limits.five_hour.used_percentage, second.out.rate_limits.model_scoped[0].used_percentage, second.out.model_scoped_captured_at], [0, 50, 95, old.model_scoped_captured_at]);
    assert.equal(lines().length, 2, 'Haiku only after get_usage');
    assert.deepEqual([json('quotas.json').extra_usage_captured_at, 'extra_usage' in second.out], [old.extra_usage_captured_at, false], 'the credits keep their time, and are too old');

    // Without quotas in the input: refreshed while the credits show, since the amount moves.
    const due = () => fs.writeFileSync(path.join(sessions, 'refresh.json'), JSON.stringify({ captured_at: at(-301) }));
    const five_hour = { used_percentage: 100, resets_at: at(3600) }, rate_limits = { five_hour };
    fs.writeFileSync(path.join(sessions, 'quotas.json'), JSON.stringify({ rate_limits, rate_limits_captured_at: at(1), extra_usage: paid, extra_usage_captured_at: at(0) }));
    claude(say(usage(row, { ...extra, is_enabled: false })));
    due();
    assert.match(strip(render()), /Paid credit €42 \/ €120/);
    await until('the refresh ends', () => json('quotas.json')?.extra_usage === null);
    due();
    assert.doesNotMatch(strip(render()), /credit/i, 'credits turned off');
    assert.ok(json('refresh.json').captured_at < at(-60), 'no refresh then');

    // Uninstalled during a refresh: nothing comes back.
    const copy = path.join(dir, 'statusline');
    claude(`rm -rf "${copy}" "${sessions}"; ${say(usage(row))}`);
    for (const args of [['--background'], []]) {
      fs.mkdirSync(copy);
      for (const f of ['lib.mjs', 'refresh-usage.mjs']) fs.copyFileSync(new URL(f, import.meta.url), path.join(copy, f));
      start(pathToFileURL(path.join(copy, 'refresh-usage.mjs')), 80, undefined, ...args);
      assert.ok(!fs.existsSync(copy) && !fs.existsSync(sessions), `nothing is written after an uninstall ${args}`);
    }

    // A relative Claude dir: claude, which runs in it, gets the same one.
    fs.rmSync(calls);
    claude(say(usage(row)));
    environment.CLAUDE_CONFIG_DIR = path.relative(process.cwd(), dir);
    start('./refresh-usage.mjs', 80, undefined, '--background');
    environment.CLAUDE_CONFIG_DIR = dir;
    assert.equal(lines()[0].split(' ')[2], dir);

    // A request too large for the pipe: EPIPE every time from a claude that does not read it. The answer is kept, and only
    // a claude that had to be killed (here: too much output) takes the group with it.
    const preload = path.join(dir, 'preload.cjs'), quotas = path.join(sessions, 'quotas.json');
    fs.writeFileSync(preload, `const cp = require('node:child_process'), real = cp.spawnSync;
cp.spawnSync = (file, args, options) => real(file, args, { ...options, input: options.input + ' '.repeat(1 << 22), maxBuffer: Number(process.env.MAX_BUFFER ?? 1 << 20) });
require('node:module').syncBuiltinESMExports();`);
    const leader = extra => spawnSync(process.execPath, ['--require', preload, fileURLToPath(new URL('./refresh-usage.mjs', import.meta.url)), '--background'],
      { env: { ...environment, ...extra }, detached: true });
    fs.rmSync(quotas, { force: true });
    rewrite(stub, `#!/bin/sh\n${say(usage(row))}\n`);
    assert.deepEqual([leader().signal, fs.existsSync(quotas)], [null, true], 'a complete answer is kept');
    fs.rmSync(quotas);
    rewrite(stub, `#!/bin/sh\n${say(usage(row))}\nyes\n`);
    assert.deepEqual([leader({ MAX_BUFFER: '4096' }).signal, fs.existsSync(quotas)], ['SIGKILL', true], 'what a killed claude started goes too, its answer is kept');
  }
  claude('exit 1');
  const failed = byHand();
  assert.deepEqual([failed.status, Object.keys(failed.out)], [1, ['context']]);

  // The branch, and nothing else from git.
  const project = path.join(dir, 'project'), under = (...p) => path.join(dir, ...p);
  const git = (cwd, ...args) => {
    const r = spawnSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { env: environment, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  };
  if (spawnSync('git', ['init', '-q', project]).status === 0) {
    const repo = (name, branch) => { git(dir, 'init', '-q', name); git(under(name), 'symbolic-ref', 'HEAD', `refs/heads/${branch}`); };
    const commit = name => git(under(name), 'commit', '-q', '--allow-empty', '-m', 'a');
    repo('project', 'trunk'); commit('project'); git(project, 'tag', 'trunk');
    fs.writeFileSync(under('project', 'new file'), '');
    if (windows) fs.copyFileSync(path.join(process.env.SystemRoot, 'System32', 'whoami.exe'), path.join(project, 'git.exe'));
    repo('unborn', 'feat/first');
    repo('detached', 'trunk'); commit('detached'); git(under('detached'), 'checkout', '-q', '--detach');
    git(project, 'worktree', 'add', '-q', '-b', 'linked-branch', under('linked'));
    fs.mkdirSync(under('plain'));
    repo('marks', 'a\u202eb\u200bc');
    const shows = (cwd, end, extra) => {
      const top = () => strip(spawnSync(process.execPath, [fileURLToPath(new URL('./e-cadre.mjs', import.meta.url))],
        { cwd: project, env: { ...environment, COLUMNS: '160', ...extra }, encoding: 'utf8', input: JSON.stringify({ cwd }) }).stdout).split('\n')[0];
      // A busy machine can go over the time git has.
      let last;
      assert.ok(Array.from({ length: 5 }).some(() => (last = top()).endsWith(`─ ${end} ─╮`)), `${cwd}: ${last}`);
    };
    for (const [cwd, end] of [[project, 'project  trunk'], ['.', '.  trunk'], [under('unborn'), 'unborn  feat/first'],
      [under('detached'), 'detached  HEAD (no branch)'], [under('linked'), 'linked  linked-branch'], [under('marks'), 'marks  abc'], [under('plain'), 'plain']]) shows(cwd, end);
    shows(project, 'project', { PATH: under('plain') });
    if (!windows) {
      const log = under('git-calls'), stub = body => { fs.writeFileSync(under('plain', 'git'), `#!/bin/sh\necho "$*" >> "${log}"\n${body}\n`, { mode: 0o755 }); return { PATH: under('plain') }; };
      shows(project, 'project  stub', stub('echo refs/heads/stub'));
      shows(project, 'project', stub('echo "no developer tools" >&2; exit 1'));
      assert.deepEqual([...new Set(fs.readFileSync(log, 'utf8').trim().split('\n'))], [`-C ${project} symbolic-ref -q HEAD`], 'the only git command');
    }
  }
} finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }

// The account badge and the Claude dir, with a copy of the status line in scratch homes.
const win = path.win32;
for (const [folder, name, only] of [['/h/a/.claude-work', 'Work'], ['/h/a/.claude-pro/', 'Pro'], ['/opt/x/claude-cfg', 'Cfg'], ['~/dotfiles/claude', 'Claude'],
  ['/srv/claude-pro/team', 'Team'], ['C:\\Users\\a b\\.claude-work\\', 'Work', win], ['C:/a b/.claude-work', 'Work', win], ['D:\\', 'Claude', win],
  ['/x/.claude-mon e\u0301quipe', 'Mon équipe'], ['/x/claude_' + 'a'.repeat(99), 'A' + 'a'.repeat(10) + '…'],
  ['/x/.claude-\x1b\x07w\u202e\n漢', 'W'], ['/x/漢字', 'Claude'], ['/', 'Claude']]) {
  for (const p of only ? [only] : [path.posix, win]) assert.equal(accountName(folder, p), name, JSON.stringify(folder));
}

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'statusline-'));
try {
  const at = (...p) => path.join(home, ...p), put = (f, data = '') => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
  const install = (dir, lang) => { fs.cpSync(fileURLToPath(new URL('.', import.meta.url)), dir, { recursive: true }); put(path.join(dir, 'lang'), lang); };
  const env = { ...environment, HOME: home, USERPROFILE: home, COLUMNS: '120', HC_TERMINAL_ID: 't1' };
  delete env.CLAUDE_CONFIG_DIR;
  // Runs the status line of `from`, and returns its first row and what herdr reads.
  const badge = (from, config, input = {}) => {
    const r = spawnSync(process.execPath, [path.join(from, 'e-cadre.mjs')], { cwd: home, encoding: 'utf8', input: JSON.stringify({ session_id: 's', cwd: home, ...input }),
      env: { ...env, ...(config && { CLAUDE_CONFIG_DIR: config }) } });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.split('\n').every(l => vlen(l) === 116), r.stdout);
    return { out: r.stdout, name: strip(r.stdout).match(/^╭─ (.+?) /)[1], herdr: fs.readFileSync(at('.local', 'state', 'herdr-session-bar', 't1.account'), 'utf8') };
  };
  const pink = '38;2;253;121;168m', blue = '38;2;116;185;255m';
  for (const [lang, personal] of [['en', 'Personal'], ['fr', 'Perso']]) {
    const line = at(lang);
    install(line, lang);
    for (const [config, name, color] of [[undefined, personal, pink], [at('.claude') + '/', personal, pink], [at('.claude-work'), 'Work', blue],
      [at('.claude-pro'), 'Pro', blue], [at('claude-cfg'), 'Cfg', blue], [at('dotfiles', 'claude'), 'Claude', blue]]) {
      const got = badge(line, config);
      assert.deepEqual([got.name, got.herdr, got.out.includes(color + name)], [name, name, true], `${lang} ${config}`);
    }
  }

  // The credits, in the bottom border: only while a quota is full.
  const account = at('.claude-credit'), full = { five_hour: { used_percentage: 100, resets_at: soon(3600) }, seven_day: { used_percentage: 60, resets_at: soon(5 * 86400) } };
  const calm = { five_hour: full.five_hour, seven_day: { used_percentage: 20, resets_at: soon(5 * 86400) } };
  const warning = (lang, { credit = {}, rate_limits = calm, columns = 100, age = 0, ...input } = {}) => {
    fs.rmSync(path.join(account, 'statusline-input.json'), { force: true });
    put(path.join(account, 'statusline-sessions', 'quotas.json'), JSON.stringify({ captured_at: soon(0), ...credits(soon(-age)), extra_usage: { ...extra, ...credit },
      rate_limits: { model_scoped: input.scoped }, model_scoped_captured_at: soon(0) }));
    const r = spawnSync(process.execPath, [path.join(at(lang), 'e-cadre.mjs')], { cwd: home, encoding: 'utf8', input: JSON.stringify({ session_id: 's', cwd: home, rate_limits, ...input }),
      env: { ...env, CLAUDE_CONFIG_DIR: account, COLUMNS: String(columns), STATUSLINE_REFRESH: '1' } });
    assert.equal(r.status, 0, r.stderr);
    const rows = r.stdout.split('\n');
    assert.ok(rows.length === 5 && rows.every(l => vlen(l) === Math.max(40, columns - 4)), r.stdout);
    return { text: strip(rows[4]).replace(/^╰─*|─*╯$/g, '').trim(), red: rows[4].includes('38;2;255;118;117m'), orange: rows[4].includes('38;2;254;161;114m') };
  };
  const text = (...args) => warning(...args).text;
  // The Node of Alpine only knows how English writes an amount: 1 234,56 € is then €1,234.56.
  const amounts = Intl.NumberFormat.supportedLocalesOf('fr').length ? s => s : s => s.replace(/(\d[\d ,]*) €/g, (_, n) => `€${n.replace(',', '.').replaceAll(' ', ',')}`);
  // Kept away from midnight UTC on the 1st, when an amount received just before is of the month before.
  const age = Math.min(500, (Date.now() - Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth())) / 1000 | 0);
  assert.deepEqual([warning('en', { age }), warning('fr', { age })], [{ text: 'Paid credit €42 / €120', red: false, orange: true }, { text: amounts('Crédit payant 42 € / 120 €'), red: false, orange: true }]);
  const fableFull = [{ ...fable, used_percentage: 100, resets_at: soon(86400) }], under = { ...calm, five_hour: { used_percentage: 99, resets_at: soon(60) } };
  const fullUntil = lang => new RegExp(`^5h ${lang === 'fr' ? 'plein jusqu’à' : 'full until'} (\\S+ )?\\d+:\\d\\d$`);
  for (const [what, options] of Object.entries({ 'under 100 %': { rate_limits: under }, 'past its reset': { rate_limits: { ...calm, five_hour: { used_percentage: 100, resets_at: soon(-5) } } },
    'no quota': { rate_limits: null }, 'a model not in use': { rate_limits: under, scoped: fableFull, model: { id: 'claude-opus-5-6', display_name: 'Opus 5.6' } },
  })) assert.equal(text('en', options), '', what);
  // Full, and nothing pays for what goes on: until when.
  for (const [what, options] of Object.entries({ off: { credit: { is_enabled: false } }, old: { age: 700 }, 'odd currency': { credit: { currency: '\x1b[2' } },
    'an input that names credits itself': { credit: { is_enabled: false }, extra_usage: extra } })) for (const lang of ['en', 'fr']) assert.match(text(lang, options), fullUntil(lang), what);
  assert.match(text('en', { credit: { is_enabled: false }, rate_limits: { seven_day: { used_percentage: 100, resets_at: soon(3 * 86400) } }, columns: 40 }), /^7d full until \S+ \d+:\d\d$/, 'the week, in 40 columns');
  assert.equal(text('en', { rate_limits: under, scoped: fableFull, model: { id: 'claude-fable-5', display_name: 'Fable 5' } }), 'Paid credit €42 / €120', 'the model in use');
  assert.equal(text('en', { rate_limits: { seven_day: { used_percentage: 100, resets_at: soon(86400) } } }), 'Paid credit €42 / €120', 'the weekly quota');
  for (const [credit, red] of [[{ used_credits: 10799 }, false], [{ used_credits: 10800 }, true], [{ spend_limit_reached: true }, true], [{ is_enabled: false, spend_limit_reached: true }, true], [{ spend_limit_reached: true, monthly_limit: null }, true]]) assert.equal(warning('en', { credit }).red, red, JSON.stringify(credit));
  for (const [credit, en, fr] of [[{ monthly_limit: null }, 'Paid credit €42', 'Crédit payant 42 €'], [{ used_credits: 0 }, 'Paid credit €0 / €120', 'Crédit payant 0 € / 120 €'], [{ used_credits: 42 }, 'Paid credit €0.42 / €120', 'Crédit payant 0,42 € / 120 €'],
    [{ used_credits: 11999 }, 'Paid credit €119 / €120', 'Crédit payant 119 € / 120 €'], [{ currency: 'usd', monthly_limit: 250000 }, 'Paid credit $42 / $2,500', null], [{ currency: 'JPY', decimal_places: 0 }, 'Paid credit ¥4,250 / ¥12,000', null]]) {
    assert.equal(text('en', { credit }), en);
    if (fr) assert.equal(text('fr', { credit }), amounts(fr));
  }
  // Stopped by a limit: said, with the amount as approximate, and until when the quota is full where there is room. Never for a limit that nothing says is reached.
  for (const credit of [{ spend_limit_reached: true }, { is_enabled: false, disabled_reason: 'org_level_disabled_until' }, { is_enabled: false, disabled_reason: 'out_of_credits' }]) {
    for (const [lang, stopped] of [['en', 'Credits stopped ≈€42 / €120'], ['fr', amounts('Crédits arrêtés ≈42 € / 120 €')]]) {
      const [amount, until, ...more] = text(lang, { credit }).split(' ─ ');
      assert.deepEqual([amount, more], [stopped, []], JSON.stringify(credit));
      assert.match(until, fullUntil(lang), 'nothing pays any more: until when');
    }
    assert.deepEqual([text('en', { credit, columns: 40 }), text('fr', { credit, columns: 40 })], ['Credits stopped ≈€42 / €120', amounts('Crédits arrêtés ≈42 € / 120 €')], `40 columns: ${JSON.stringify(credit)}`);
  }
  for (const credit of [{ spend_limit_reached: undefined, disabled_reason: undefined }, { used_credits: 12000 }, { disabled_reason: 'member_level_disabled' }]) {
    assert.doesNotMatch(text('en', { credit }), /stopped|≈/, JSON.stringify(credit));
  }

  // Narrow: the credits lose their limit, then the other quota goes, then the amount: never cut in the middle.
  const soonFull = { ...full, seven_day: { used_percentage: 60, resets_at: soon(5 * 86400) } };
  for (const [columns, en, fr] of [[160, /^Paid credit €42 \/ €120 ─ 7d full around \S+ \d+:\d\d$/, /^Crédit payant 42 € \/ 120 € ─ 7j plein vers \S+ \d+:\d\d$/],
    [56, /^Paid credit €42 ─ 7d full around \S+ \d+:\d\d$/, /^Crédit payant 42 € ─ 7j plein vers \S+ \d+:\d\d$/], [40, /^Paid credit €42 \/ €120$/, /^Crédit payant 42 € \/ 120 €$/]]) {
    for (const [lang, expected] of [['en', en], ['fr', fr]]) assert.match(text(lang, { rate_limits: soonFull, columns }), new RegExp(amounts(expected.source)), `${lang} ${columns}`);
  }
  assert.equal(text('fr', { columns: 40, credit: { used_credits: 1e12, monthly_limit: 1e12, decimal_places: 0, spend_limit_reached: true } }), 'Crédits arrêtés');
  assert.deepEqual([warning('en', { rate_limits: { five_hour: { used_percentage: 88, resets_at: soon(9540) } } })].map(a => [/^5h full around (\S+ )?\d+:\d\d$/.test(a.text), a.red]), [[true, true]], 'before its reset at this pace');

  // The situations of the design, at each width, in two languages: 5 whole rows, and what they say.
  const todo = (n, of) => use('t', 'TodoWrite', { todos: Array.from({ length: of }, (_, i) => ({ content: 'x', status: i < n ? 'completed' : 'pending' })) });
  // Where it is this hour now, for the times that say no day.
  const zoneAt = hour => { const hours = (hour - new Date().getUTCHours() + 36) % 24 - 12; return `Etc/GMT${hours > 0 ? '-' : '+'}${Math.abs(hours)}`; };
  let zone = zoneAt(12);
  const situation = (lang, columns, input, ...calls) => {
    const config = at('.claude-design'), file = path.join(config, 't.jsonl');
    fs.rmSync(path.join(config, 'statusline-input.json'), { force: true });
    put(file, turn(...calls)); put(path.join(config, 'settings.json'), enabledPony); put(path.join(config, '.caveman-active'), input.badges ? 'caveman' : 'off'); put(path.join(config, '.ponytail-active'), input.badges ? 'ultra' : 'off');
    const r = spawnSync(process.execPath, [path.join(at(lang), 'e-cadre.mjs')], { encoding: 'utf8', input: JSON.stringify({ transcript_path: file, cwd: at('aurora-shop'), model: { display_name: 'Opus 5.6' }, effort: { level: 'medium' }, thinking: { enabled: true }, permission_mode: 'auto', ...input }),
      env: { ...env, CLAUDE_CONFIG_DIR: config, COLUMNS: String(columns), STATUSLINE_REFRESH: '1', CLAUDE_CODE_AUTO_COMPACT_WINDOW: '400000', TZ: zone } });
    assert.equal(r.status, 0, r.stderr);
    const rows = strip(r.stdout).split('\n');
    assert.ok(rows.length === 5 && rows.every(l => vlen(l) === Math.max(40, columns - 4)) && rows.slice(1, 4).every(l => /^│ .* │$/.test(l)), `${lang} ${columns}:\n${r.stdout}`);
    return rows;
  };
  const enabledPony = JSON.stringify({ enabledPlugins: { 'ponytail@ponytail': true } });
  const context = (used_percentage, used) => ({ context_window: { used_percentage, current_usage: { input_tokens: used } } });
  const quotas = (five, week) => ({ rate_limits: { five_hour: { used_percentage: five, resets_at: soon(9540) }, seven_day: { used_percentage: week, resets_at: soon(229000) } } });
  const cached = { prompt_cache: { caching_observed: true, warm: true, expires_at: soon(3000), recache_tokens_if_cold: 336000 } };
  const agent = (id, subagent_type) => use(id, 'Agent', { subagent_type }), two = [agent('1', 'explorer'), agent('2', 'tester'), todo(4, 7)];
  const long = 'international-payments-platform-of-the-whole-company';
  for (const lang of ['en', 'fr']) for (const columns of [40, 44, 60, 76, 80, 100, 104, 105, 120, 160]) {
    const s = (input, ...calls) => situation(lang, columns, input, ...calls), en = lang === 'en';
    const busy = s({ ...context(58, 232000), ...quotas(46, 41), ...cached, agent: { name: 'project-manager' }, fast_mode: true, badges: true }, ...two);
    assert.match(busy[0], /^╭─ Design +Opus 5\.6 +@project-manager /);
    assert.match(busy[1], columns < 80 ? /^│ ctx ●+·+ +58 ?% .*41 ?% │$/ : /^│ ctx ●+·+ +58 ?% 232k\/400k .*41 ?% \S+ \d+:\d\d +│$/);
    assert.match(busy[2], /^│ 5h  ●+·+ +46 ?% \d+:\d\d/);
    assert.match(busy[3], columns < 60 ? /^│ ● explorer \+1 · 4\/7 +cache \d+:\d\d │$/ : en ? /^│ ● explorer  ● tester   task 4\/7 +cache \d+:\d\d │$/ : /^│ ● explorer  ● tester   tâche 4\/7 +cache \d+:\d\d │$/);
    assert.match(busy[4], columns > 104 ? /^╰─ \[CAVEMAN\] \[PONYTAIL:ULTRA\] ─+╯$/ : /^╰─ \[CAVE\] \[PONY:ULTRA\] ─+╯$/);
    const calm = s({ ...context(24, 96000), ...quotas(22, 18), prompt_cache: { ...cached.prompt_cache, warm: false } }, todo(7, 7));
    assert.doesNotMatch(calm[0], /@/, 'no agent of the session');
    assert.match(calm[3], new RegExp(`^│ ${en ? 'nothing running' : 'rien en cours'} +${en ? 'cold cache' : 'cache froid'}${columns < 60 ? '' : en ? ', 336k to re-read' : ', 336k à relire'} │$`), 'a finished list is no work');
    assert.match(calm[4], /^╰─+╯$/, 'badges off');
    const fresh = s({});
    assert.ok(/0 ?% .*–/.test(fresh[1]) && /^│ 5h  ·+ +–/.test(fresh[2]) && fresh[3].includes(en ? 'no cache yet' : 'pas de cache'), fresh.join('\n'));
    assert.match(s(context(34, 136000))[2], /^│ +│$/, 'no quota after an answer');
    s({ ...context(100, 999600), ...quotas(100, 99), ...cached, agent: { name: long }, cwd: at(long), output_style: { name: long }, workspace: { added_dirs: ['a', 'b'] }, permission_mode: 'acceptEdits', badges: true }, agent('1', long), agent('2', long), agent('3', long), todo(10, 120));
  }
  // At night the 5 hours end tomorrow: the day is said where there is room, and the time is never cut.
  zone = zoneAt(23);
  for (const lang of ['en', 'fr']) for (const columns of [40, 76, 80, 160]) {
    assert.match(situation(lang, columns, quotas(46, 41))[2], columns < 80 ? /^│ 5h  ●+·+ +46 ?% \d:\d\d / : /^│ 5h  ●+·+ +46 ?% \S+ \d:\d\d /, `${lang} ${columns}`);
  }
  zone = zoneAt(12);
  assert.match(situation('en', 76, { rate_limits: { five_hour: { used_percentage: 12345, resets_at: soon(3 * 86400) } } })[2], /^│ 5h  ●+12345% +│$/, 'odd values');
  const rich = situation('en', 160, { ...context(34, 136000), output_style: { name: 'Explanatory' }, workspace: { added_dirs: ['a', 'b'] }, vim: { mode: 'INSERT' } });
  assert.match(rich[0], / style Explanatory ─+ aurora-shop \+2 dirs ─╮$/);
  // Several models with a quota: the one in use, else the fullest.
  for (const [id, name] of [['claude-fable-5', 'Fable'], ['claude-opus-5-6', 'Sonnet']]) {
    put(path.join(account, 'statusline-sessions', 'quotas.json'), JSON.stringify({ captured_at: soon(0), model_scoped_captured_at: soon(0), rate_limits: { model_scoped: [{ ...fable, used_percentage: 20, resets_at: soon(86400) }, { display_name: 'Sonnet', used_percentage: 60, resets_at: soon(86400) }] } }));
    const r = spawnSync(process.execPath, [path.join(at('en'), 'e-cadre.mjs')], { cwd: home, encoding: 'utf8', input: JSON.stringify({ model: { id } }), env: { ...env, CLAUDE_CONFIG_DIR: account, STATUSLINE_REFRESH: '1' } });
    assert.match(strip(r.stdout).split('\n')[2], new RegExp(` ${name} +●`), id);
  }

  for (const f of ['.claude.json', 'settings.json']) put(at('.claude-work', f), '{}');
  // Without the variable: the folder the script was called from, through a link too, else ~/.claude. Another path to ~/.claude
  // (link, letter case) is still the default account.
  const dotfiles = at('dotfiles', 'statusline'), wrote = dir => fs.existsSync(at(dir, 'statusline-input.json'));
  const forget = () => ['.claude', '.claude-work', 'dotfiles'].forEach(d => fs.rmSync(at(d, 'statusline-input.json'), { force: true }));
  install(dotfiles, 'en');
  fs.symlinkSync(dotfiles, at('.claude', 'statusline'), 'junction');
  fs.symlinkSync(dotfiles, at('.claude-work', 'statusline'), 'junction');
  put(at('.claude', 'settings.json'), '{}');
  fs.symlinkSync(at('.claude'), at('linked'), 'junction');
  for (const [from, dir, name] of [[at('.claude-work', 'statusline'), '.claude-work', 'Work'], [dotfiles, '.claude', 'Personal'],
    ...['.claude', 'linked', '.CLAUDE'].map(d => [at(d, 'statusline'), '.claude', 'Personal'])].filter(([from]) => fs.existsSync(from))) {
    forget();
    assert.equal(badge(from).name, name, from);
    assert.deepEqual(['.claude', '.claude-work', 'dotfiles'].filter(wrote), [dir], from);
  }

  // The refresh asks the same account, and never names the default one, even when the dotfiles folder looks like an account.
  put(at('dotfiles', '.claude.json'), '{}'); put(at('dotfiles', 'settings.json'), '{}');
  if (process.platform !== 'win32') {
    const asked = at('asked');
    put(at('.local', 'bin', 'claude'), `#!/bin/sh\necho "\${CLAUDE_CONFIG_DIR-unset}" >> "${asked}"\n${say(usage(row))}\n`);
    fs.chmodSync(at('.local', 'bin', 'claude'), 0o755);
    for (const [dir, expected] of [['.claude-work', at('.claude-work')], ['.claude', 'unset']]) {
      fs.rmSync(asked, { force: true });
      badge(at(dir, 'statusline'), undefined, { rate_limits: limits });
      await until('the refresh ends', () => fs.existsSync(at(dir, 'statusline-sessions', 'quotas.json')));
      assert.equal(fs.readFileSync(asked, 'utf8'), expected + '\n', dir);
    }
  }
} finally { fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }

// The newer version of this setup, from the lookup that hooks/volchan-new-version.mjs reads: the first thing to get shorter on a narrow line.
const setup = fs.mkdtempSync(path.join(os.tmpdir(), 'statusline-'));
try {
  const put = (f, data) => { fs.mkdirSync(path.dirname(path.join(setup, f)), { recursive: true }); fs.writeFileSync(path.join(setup, f), JSON.stringify(data)); };
  put('volchan-code/manifest.json', { version: '0.9.0' });
  // Old enough for a lookup, which a render never starts.
  const saved = { captured_at: 1, version: '0.10.0' };
  put('statusline-sessions/new-version.json', saved);
  const foot = (columns, off = '') => {
    const r = spawnSync(process.execPath, [fileURLToPath(new URL('e-cadre.mjs', import.meta.url))], { encoding: 'utf8', input: JSON.stringify({ cwd: setup }),
      env: { ...environment, CLAUDE_CONFIG_DIR: setup, HOME: setup, USERPROFILE: setup, COLUMNS: String(columns), VOLCHAN_CODE_NO_VERSION_CHECK: off, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '' } });
    assert.equal(r.status, 0, r.stderr);
    const rows = strip(r.stdout).split('\n');
    assert.ok(rows.length === 5 && rows.every(l => vlen(l) === Math.max(40, columns - 4)), `${columns} columns:\n${r.stdout}`);
    if (/Volchan code/.test(rows[4])) assert.ok(r.stdout.includes('\x1b]8;;https://github.com/volchan/volchan-code/releases/tag/v0.10.0\x1b\\'), 'a link to its release');
    return rows[4];
  };
  for (const columns of [40, 80, 100, 160]) {
    assert.match(foot(columns), /^╰─+ Volchan code v0\.10\.0 (available|dispo) ─╯$/);
    assert.match(foot(columns, '1'), /^╰─+╯$/, 'turned off');
  }
  // It gets shorter, then goes, before a badge does.
  fs.writeFileSync(path.join(setup, '.caveman-active'), 'commit');
  assert.match(foot(44), /^╰─ \[CAVE:COMMIT\] ─+╯$/);
  assert.match(foot(48), /^╰─ \[CAVE:COMMIT\] ─+ (update|maj) Volchan code ─╯$/);
  fs.rmSync(path.join(setup, '.caveman-active'));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(setup, 'statusline-sessions/new-version.json'), 'utf8')), saved);
  put('volchan-code/manifest.json', { version: '0.10.0' });
  assert.doesNotMatch(foot(160), /0\.10\.0/, 'gone at once after an update');
} finally { fs.rmSync(setup, { recursive: true, force: true }); }

// The palettes: each text reads on the usual backgrounds, also once Claude Code turned it into one of 256 colours.
{
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), linear = v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  const mix = (rows, c) => rows.map(row => row.reduce((n, k, i) => n + k * c[i], 0));
  const contrast = (a, b) => { const [low, high] = [a, b].map(c => mix([[0.2126, 0.7152, 0.0722]], c.map(linear))[0]).sort((x, y) => x - y); return (high + 0.05) / (low + 0.05); };
  // As Claude Code 2.1.358 does it (seen on 36 colours, also in tmux): not always the nearest one.
  const few = ([r, g, b]) => {
    if (r === g && g === b) return r < 8 ? [0, 0, 0] : r > 248 ? [255, 255, 255] : Array(3).fill(8 + 10 * Math.round((r - 8) / 247 * 24));
    return [r, g, b].map(v => [0, 95, 135, 175, 215, 255][Math.round(v / 255 * 5)]);
  };
  assert.deepEqual(['#fdcb6e', '#444444', '#fafafa'].map(h => few(rgb(h))), [[255, 215, 135], [68, 68, 68], [255, 255, 255]]);
  assert.equal(contrast([0, 0, 0], [255, 255, 255]).toFixed(2), '21.00');
  // White, One Light, Solarized, Gruvbox, Rosé Pine Dawn, Catppuccin Latte, Tokyo Night Day. Black, GitHub, VS Code, Catppuccin Mocha.
  const grounds = { light: ['#ffffff', '#fafafa', '#fdf6e3', '#fbf1c7', '#faf4ed', '#eff1f5', '#e1e2e7'], dark: ['#000000', '#0d1117', '#1e1e1e', '#1e1e2e'] };
  for (const [name, palette] of Object.entries(PALETTES)) {
    assert.deepEqual(Object.keys(palette).filter(role => !role.endsWith('Bar')), Object.keys(PALETTES.dark), name);
    if (name.startsWith('light')) assert.deepEqual(Object.keys(palette).slice(12), ['okBar', 'warnBar', 'highBar', 'alertBar'], name);
    for (const [role, hex] of Object.entries(palette)) for (const ground of grounds[name.split('-')[0]]) for (const c of [rgb(hex), few(rgb(hex))]) {
      const got = contrast(c, rgb(ground)), isExact = c.join() === rgb(hex).join();
      let least = 4.5;
      if (role.endsWith('Bar')) least = 3;
      if (role === 'frame') least = name.startsWith('light') ? 3 : 1.4;
      // Accepted: the gold of the light bars gets paler in 256 colours, 2.58 on the darkest of these backgrounds. The number says the level too.
      if (name === 'light' && role === 'warnBar' && !isExact) least = 2.5;
      assert.ok(got >= least, `${name}: ${role} ${hex}${isExact ? '' : ' in 256 colours'} on ${ground} has a contrast of ${got.toFixed(2)}, ${least} at least`);
    }
  }
  // Without red cones, then without green ones (Viénot 1999, on linear light). The distance is that of OKLab: 0.02 is just seen side by side.
  const blind = { protan: [[0.11238, 0.88762, 0], [0.11238, 0.88762, 0], [0.00401, -0.00401, 1]], deutan: [[0.29275, 0.70725, 0], [0.29275, 0.70725, 0], [-0.02234, 0.02234, 1]] };
  const oklab = c => mix([[0.2104542553, 0.793617785, -0.0040720468], [1.9779984951, -2.428592205, 0.4505937099], [0.0259040371, 0.7827717662, -0.808675766]],
    mix([[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]], c).map(Math.cbrt));
  for (const name of ['dark-daltonized', 'light-daltonized']) for (const [eye, rows] of Object.entries(blind)) for (const as of [c => c, few]) for (const end of ['', 'Bar']) {
    const seen = ['ok', 'warn', 'high', 'alert'].map(role => [role + end, oklab(mix(rows, as(rgb(PALETTES[name][role + end] ?? PALETTES[name][role])).map(linear)))]);
    seen.forEach(([a, x], i) => seen.slice(i + 1).forEach(([b, y]) => {
      const apart = Math.hypot(...x.map((v, k) => v - y[k]));
      assert.ok(apart >= 0.06, `${name}, ${eye}${as === few ? ', 256 colours' : ''}: ${a} and ${b} look the same (${apart.toFixed(3)})`);
    }));
  }
}

// The palette follows the theme of Claude Code.
const themed = fs.mkdtempSync(path.join(os.tmpdir(), 'statusline-'));
try {
  const cfg = path.join(themed, '.claude'), project = path.join(themed, 'project');
  const put = (f, data) => { fs.mkdirSync(path.dirname(path.join(themed, f)), { recursive: true }); fs.writeFileSync(path.join(themed, f), typeof data === 'string' ? data : JSON.stringify(data)); };
  const env = { ...environment, HOME: themed, USERPROFILE: themed, COLUMNS: '104', STATUSLINE_REFRESH: '1' };
  delete env.CLAUDE_CONFIG_DIR;
  // Every role but the default account, which has its own test: the badges and the levels too.
  put('.claude/.caveman-active', 'full'); fs.mkdirSync(project);
  const input = { model: { display_name: 'Opus' }, cwd: project, workspace: { current_dir: project, project_dir: project, added_dirs: ['/a'] }, effort: { level: 'high' }, thinking: { enabled: true },
    output_style: { name: 'Learning' }, permission_mode: 'bypassPermissions', context_window: { used_percentage: 60, current_usage: { input_tokens: 9 } },
    rate_limits: { five_hour: { used_percentage: 20, resets_at: soon(3600) }, seven_day: { used_percentage: 75, resets_at: soon(86400) } } };
  const draw = (extra = {}) => {
    const r = spawnSync(process.execPath, [fileURLToPath(new URL('./e-cadre.mjs', import.meta.url))], { encoding: 'utf8', timeout: 10000, input: JSON.stringify(input), env: { ...env, ...extra } });
    assert.equal(r.stderr, '');
    assert.ok(r.stdout, 'something is drawn');
    const used = new Set(Array.from(r.stdout.matchAll(/\x1b\[38;2;(\d+);(\d+);(\d+)m/g), ([, ...c]) => `#${c.map(v => Number(v).toString(16).padStart(2, '0')).join('')}`));
    const names = Object.keys(PALETTES).filter(name => [...used].every(c => Object.values(PALETTES[name]).includes(c)));
    return { name: names[0] ?? `none: ${[...used]}`, layout: strip(r.stdout), out: r.stdout };
  };
  const follows = (expected, when, extra) => assert.equal(draw(extra).name, expected, when);
  follows('dark', 'no settings');
  put('.claude.json', { theme: 'light' }); follows('light', 'the theme of an older version');
  const { layout } = draw();
  for (const [theme, expected] of [['dark', 'dark'], ['light', 'light'], ['dark-daltonized', 'dark-daltonized'], ['light-daltonized', 'light-daltonized'], ['dark-ansi', 'dark'], ['light-ansi', 'light'],
    ['auto', 'dark'], ['new-theme', 'dark'], ['__proto__', 'dark'], ['', 'dark'], ['custom:gone', 'dark'], ['custom:../settings', 'dark'], ['custom:plugin:light', 'dark']]) {
    put('.claude/settings.json', { theme }); follows(expected, theme);
    assert.equal(draw().layout, layout, `${theme}: only the colours change`);
  }
  // The dots of a gauge and its number, at 20, 60, 75 and 90%.
  const code = hex => `\x1b[38;2;${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(';')}m`;
  for (const [name, palette] of Object.entries(PALETTES)) for (const [p, level] of [[20, 'ok'], [60, 'warn'], [75, 'high'], [90, 'alert']]) {
    put('.claude/settings.json', { theme: name }); input.context_window.used_percentage = p;
    const row = draw().out.split('\n')[1];
    assert.ok(row.includes(`${code(palette[`${level}Bar`] ?? palette[level])}●`), `${name}, ${p}%: the dots`);
    assert.ok(row.includes(`${code(palette[level])}${p}%`), `${name}, ${p}%: the number`);
  }
  for (const [theme, expected] of [[{ base: 'light' }, 'light'], [{ base: 'light-daltonized', overrides: { text: '#000000' } }, 'light-daltonized'], [{ name: 'x' }, 'dark'], [{ base: 'x' }, 'dark'], [{ base: { toString: 1 } }, 'dark'], ['{', 'dark'], ['null', 'dark']]) {
    put('.claude/settings.json', { theme: 'custom:mine' }); put('.claude/themes/mine.json', theme); follows(expected, `custom: ${JSON.stringify(theme)}`);
  }
  if (process.platform !== 'win32') {
    assert.equal(spawnSync('mkfifo', [path.join(cfg, 'themes', 'pipe.json')]).status, 0);
    put('.claude/settings.json', { theme: 'custom:pipe' }); follows('dark', 'a file that never ends does not block the render');
  }
  put('work/settings.json', { theme: 'custom:mine' }); put('work/themes/mine.json', { base: 'light' }); follows('light', 'the theme of another account', { CLAUDE_CONFIG_DIR: path.join(themed, 'work') });
  // Only COLORFGBG tells the background to `auto`, and `auto` alone reads it.
  put('.claude/settings.json', { theme: 'auto' });
  for (const [COLORFGBG, expected] of [['0;15', 'light'], ['0;default;15', 'light'], ['0;7', 'light'], ['15;0', 'dark'], ['7;8', 'dark'], ['12;8', 'dark'], ['0;default', 'dark'], ['15', 'dark'], ['x', 'dark'], ['', 'dark']]) follows(expected, `auto, ${COLORFGBG}`, { COLORFGBG });
  put('.claude/settings.json', { theme: 'dark' }); follows('dark', 'dark is chosen', { COLORFGBG: '0;15' });
  put('project/.claude/settings.json', { theme: 'light' }); follows('light', 'the project wins');
  put('project/.claude/settings.local.json', { theme: 'dark-daltonized' }); follows('dark-daltonized', 'then its local settings');
  put('project/.claude/settings.local.json', { theme: 3 }); follows('light', 'a value that is no text does not count');
} finally { fs.rmSync(themed, { recursive: true, force: true }); }
console.log('ok');
