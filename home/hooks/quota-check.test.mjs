// Self-check for the quota hook, in a scratch Claude dir: node quota-check.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'quota hook ')), dir = path.join(root, 'claude'), sessions = path.join(dir, 'statusline-sessions'), project = path.join(root, 'project');
const source = f => fileURLToPath(new URL(f, import.meta.url)), hook = path.join(dir, 'hooks', 'quota-check.mjs'), refreshed = path.join(dir, 'refreshed');
const now = Math.floor(Date.now() / 1000), HOUR = 3600, DAY = 24 * HOUR;
const put = (file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data)); };
const environment = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC|STATUSLINE)/i.test(k)));
Object.assign(environment, { CLAUDE_CONFIG_DIR: dir, HOME: root, USERPROFILE: root, CLAUDE_CODE_ENTRYPOINT: 'cli' });

const run = (input, env = {}) => {
  const r = spawnSync(process.execPath, [hook], { env: { ...environment, ...env }, encoding: 'utf8', timeout: 20000, input: typeof input === 'string' ? input : JSON.stringify(input) });
  assert.deepEqual([r.status, r.stderr], [0, ''], 'never fails a prompt');
  return r.stdout && JSON.parse(r.stdout).hookSpecificOutput;
};
const prompt = (session_id = 'a', env, text = 'do it') => run({ session_id, hook_event_name: 'UserPromptSubmit', prompt: text }, env)?.additionalContext ?? '';
const launch = (tool_input = {}, { session_id = 'a', env, ...more } = {}) => run({ session_id, hook_event_name: 'PreToolUse', tool_name: 'Agent', cwd: path.join(project, 'src'), model: 'claude-opus-5-6', tool_input, ...more }, env);
const asks = (...args) => launch(...args)?.permissionDecision === 'ask';

const snapshot = ({ five = 10, week = 10, fable, context = 10, at = now, reset = HOUR, model = 'claude-opus-5-6' } = {}) => ({
  captured_at: at, rate_limits_captured_at: at, model_scoped_captured_at: at, model: { id: model }, context_window: { used_percentage: context },
  rate_limits: { five_hour: { used_percentage: five, resets_at: now + reset }, seven_day: { used_percentage: week, resets_at: now + 3 * DAY },
    ...(fable && { model_scoped: [{ display_name: 'Fable', used_percentage: fable, resets_at: now + 2 * DAY }] }) } });
const write = (options, id = 'a') => put(path.join(sessions, `${id}.json`), snapshot(options));
const clean = () => { for (const f of [sessions, refreshed, path.join(dir, 'statusline-input.json')]) fs.rmSync(f, { recursive: true, force: true }); };
const fresh = (options, id) => { clean(); write(options, id); };

try {
  for (const f of ['hooks/quota-check.mjs', 'statusline/lib.mjs']) put(path.join(dir, f), fs.readFileSync(source(`../${f}`), 'utf8'));
  put(path.join(dir, 'statusline', 'refresh-usage.mjs'), `import fs from 'node:fs'; fs.appendFileSync(${JSON.stringify(refreshed)}, process.argv[2]);`);
  fs.mkdirSync(path.join(project, '.git'), { recursive: true });

  // Each window, under, on and above each level.
  for (const [key, label] of [['five', '5-hour quota'], ['week', 'Weekly quota']]) {
    fresh({ [key]: 84.9 }); assert.equal(prompt(), '', 'under');
    write({ [key]: 85 }); assert.match(prompt(), new RegExp(`^${label}: 85% used, resets \\w{3},? \\d+ \\w+,? \\d\\d:\\d\\d\\. The user .*confirm\\. For the current values, run \`node "[^"]+"\`\\.$`), 'on');
    write({ [key]: 94.9 }); assert.equal(prompt(), '', 'said once');
    write({ [key]: 95 }); assert.match(prompt(), new RegExp(`^${label}: 95% used`), 'on the second level');
    write({ [key]: 100 }); assert.equal(prompt(), '', 'said twice at most');
    fresh({ [key]: 97 }); assert.match(prompt(), /97%/); assert.equal(prompt(), '', 'straight to the second level: once');
  }
  fresh({ five: 90, week: 96 }); assert.match(prompt(), /5-hour quota: 90%.*Weekly quota: 96%/, 'both at once');
  // The command it gives runs as it is.
  fresh({ five: 90 }); const [, script] = /run `node "([^"]+)"`/.exec(prompt());
  assert.equal(script, path.join(dir, 'statusline', 'refresh-usage.mjs')); assert.ok(fs.existsSync(script));

  // Several agents launched at once: one hook speaks.
  fresh({ fable: 90 });
  const spoke = await Promise.all(Array.from({ length: 6 }, () => new Promise(done => {
    const p = spawn(process.execPath, [hook], { env: environment }); let out = ''; p.stdout.on('data', d => { out += d; }).on('end', () => done(!!out));
    p.stdin.end(JSON.stringify({ session_id: 'a', hook_event_name: 'PreToolUse', cwd: project, tool_input: { model: 'fable' } }));
  })));
  assert.equal(spoke.filter(Boolean).length, 1, 'once for all');

  // A new window starts again, a reset time rounded otherwise does not.
  fresh({ five: 90 }); assert.ok(prompt());
  write({ five: 90, reset: HOUR + 1 }); assert.equal(prompt(), '');
  write({ five: 90, reset: 5 * HOUR }); assert.match(prompt(), /90%/);
  fresh({ five: 99, reset: -1 }); assert.equal(prompt(), '', 'a window that has reset says nothing');

  // Two sessions; the quotas are those any session received last, the context is the one of the session.
  fresh({ five: 90 }); write({ five: 90 }, 'b'); assert.ok(prompt('a')); assert.ok(prompt('b')); assert.equal(prompt('a') + prompt('b'), '');
  fresh({ five: 10, at: now - 300 }); put(path.join(dir, 'statusline-input.json'), snapshot({ five: 90, context: 99 })); assert.match(prompt(), /90%/); assert.doesNotMatch(prompt('c'), /Context/);

  fresh({ context: 79.9 }); assert.equal(prompt(), '');
  write({ context: 80 }); assert.match(prompt(), /^Context: 80% used\. A compaction may/);
  write({ context: 99 }); assert.equal(prompt(), '', 'once per session');

  // Nothing to read, or nobody to answer. Nothing is remembered then.
  clean(); assert.equal(prompt(), ''); assert.equal(launch({ model: 'fable' }), '');
  for (const broken of ['', '{', '3', 'null', '[]', '{"rate_limits":null}', '{"rate_limits":"x"}', '{"rate_limits":{"five_hour":3,"seven_day":{"used_percentage":"99","resets_at":9999999999},"model_scoped":{}},"context_window":7}']) {
    put(path.join(sessions, 'a.json'), broken); assert.equal(prompt(), '', broken);
  }
  fresh({}); put(path.join(sessions, 'a.json'), { captured_at: 1, model: { id: 'x' }, context_window: { used_percentage: 5 } });
  assert.equal(prompt(), '', 'an account without quotas'); assert.ok(!fs.existsSync(path.join(sessions, 'refresh.json')), 'and no refresh');
  fresh({ five: 99, context: 99, fable: 99 });
  for (const kind of ['sdk-cli', 'sdk-ts', 'sdk-py']) { assert.equal(prompt('a', { CLAUDE_CODE_ENTRYPOINT: kind }), ''); assert.equal(launch({ model: 'fable' }, { env: { CLAUDE_CODE_ENTRYPOINT: kind } }), ''); }
  assert.equal(prompt('a', {}, '<task-notification>\n<task-id>1</task-id>'), '', 'an agent reports back');
  for (const input of ['', '{', 'null', '{}', { hook_event_name: 'UserPromptSubmit', session_id: '../a' }]) assert.equal(run(input), '');
  assert.ok(prompt(), 'said to the person afterwards');
  fs.renameSync(path.join(dir, 'statusline'), path.join(dir, 'gone')); assert.equal(prompt('z'), '', 'without the status line'); fs.renameSync(path.join(dir, 'gone'), path.join(dir, 'statusline'));
  fs.renameSync(path.join(dir, 'hooks'), path.join(root, 'dotfiles')); fs.symlinkSync(path.join(root, 'dotfiles'), path.join(dir, 'hooks'), 'junction'); write({ five: 99 }, 'linked'); assert.ok(prompt('linked'), 'hooks/ is a link');

  // Old quotas are used, with their age, and refreshed once. The start of the test is too old for this on a slow machine.
  const current = Math.floor(Date.now() / 1000);
  fresh({ five: 90, at: current - 540 }); assert.doesNotMatch(prompt(), /measured/); assert.ok(!fs.existsSync(path.join(sessions, 'refresh.json')));
  fresh({ five: 90, at: current - 1500 }); assert.match(prompt(), /\(measured 25 min ago\)/); write({ at: current - 1500 }); prompt();
  for (let i = 0; !fs.existsSync(refreshed); i++) { assert.ok(i < 100, 'refresh started'); await new Promise(r => setTimeout(r, 50)); }
  await new Promise(r => setTimeout(r, 200)); assert.equal(fs.readFileSync(refreshed, 'utf8'), '--background', 'in the background, once');

  // The quota of one model: the session runs on it, or the agent will.
  fresh({ fable: 90 }); assert.equal(prompt(), '', 'another model');
  fresh({ fable: 84, model: 'claude-fable-5-2' }); assert.equal(prompt(), '');
  write({ fable: 85, model: 'claude-fable-5-2' }); assert.match(prompt(), /^Weekly Fable quota: 85% used/); assert.equal(launch({ model: 'fable' }), '', 'already said');
  fresh({ fable: 84 }); assert.equal(launch({ model: 'fable' }), '');
  write({ fable: 85 }); assert.match(launch({ model: 'fable' }).permissionDecisionReason, /^Weekly Fable quota: 85% used, resets .* Launch this agent/); assert.equal(launch({ model: 'fable' }), '', 'once');
  write({ fable: 95 }); assert.ok(asks({ model: 'fable' }), 'and at the second level');
  fresh({ fable: 90 }); const told = launch({ model: 'fable' }, { permission_mode: 'dontAsk' }); assert.equal(told.permissionDecision, undefined, 'a question would be refused'); assert.match(told.additionalContext, /90%/);
  fresh({ fable: 90 }); const denied = launch({ model: 'fable' }, { permission_mode: 'auto' }); assert.equal(denied.permissionDecision, 'deny', 'auto mode checks the agent itself'); assert.match(denied.permissionDecisionReason, /90%.*once they confirm/);
  assert.equal(launch({ model: 'fable' }, { permission_mode: 'auto' }), '', 'then the launch goes on');
  fresh({ five: 99, week: 99 }); assert.equal(launch({ model: 'fable' }), '', 'only the quota of the model');

  const agent = (file, name, model) => put(file, `---\nname: ${name}\ndescription: model: fable\n${model ? `model: ${model}\n` : ''}---\nname: other\n`);
  agent(path.join(project, '.claude', 'agents', 'deep', 'x.md'), 'big', '"fable" # best'); agent(path.join(dir, 'agents', 'big.md'), 'big', 'haiku');
  agent(path.join(dir, 'agents', 'small.md'), 'small', 'claude-haiku-4-5'); agent(path.join(dir, 'agents', 'same.md'), 'same', 'inherit'); agent(path.join(dir, 'agents', 'free.md'), 'free');
  agent(path.join(root, 'plugin', 'agents', 'review', 'y.md'), 'security', 'claude-fable-5-1'); put(path.join(dir, 'plugins', 'installed_plugins.json'), { plugins: { 'kit@market': [{ installPath: path.join(root, 'plugin') }] } });
  put(path.join(dir, 'agents', 'huge.md'), `---\nname: huge\nmodel: fable\n---\n${'x'.repeat(1e6)}`);
  if (process.platform !== 'win32') assert.equal(spawnSync('mkfifo', [path.join(project, '.claude', 'agents', 'a.md')]).status, 0);
  const fable = { model: 'claude-fable-5-2' }, set = (model, force) => ({ env: { CLAUDE_CODE_SUBAGENT_MODEL: model, ...(force && { CLAUDE_CODE_SUBAGENT_MODEL_FORCE: '1' }) } });
  for (const [expected, input, more] of [
    [true, { subagent_type: 'big' }], [false, { subagent_type: 'big', model: 'haiku' }], [true, { subagent_type: 'kit:review:security' }], [false, { subagent_type: 'none' }], [false, { subagent_type: 'huge' }],
    [true, {}, fable], [false, { subagent_type: 'small' }, fable], [true, { subagent_type: 'same' }, fable], [true, { subagent_type: 'free' }, fable], [false, { subagent_type: 'Explore' }, fable], [true, { subagent_type: 'Plan' }, fable],
    [false, { subagent_type: 'claude-code-guide' }, fable], [false, { subagent_type: 'statusline-setup' }, fable], [true, { subagent_type: 'free' }, set('fable')], [false, { subagent_type: 'same' }, set('fable')], [false, { subagent_type: 'big' }, set('haiku', true)], [true, { subagent_type: 'fork' }, { ...fable, ...set('haiku', true) }],
  ]) { fresh({ fable: 90 }); assert.equal(asks(input, more), expected, JSON.stringify([input, more])); }
  fresh({ fable: 90, model: 'claude-fable-5-2' }); assert.ok(asks({}, { model: undefined }), 'an older Claude Code gives no model: the one of the snapshot');

  // Uninstall removes what has these names and this field.
  for (const f of fs.readdirSync(sessions)) { assert.match(f, /^[\w-]+\.json$/); if (/told/.test(f)) assert.ok(JSON.parse(fs.readFileSync(path.join(sessions, f), 'utf8')).captured_at); }
} finally { fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
console.log('ok');
