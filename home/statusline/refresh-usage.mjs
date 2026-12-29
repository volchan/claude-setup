// Refreshes the quotas, the ones of one model and the paid usage credits included, in statusline-input.json and in the file
// each render reads (fetchedFile). Asks Claude Code for its usage (get_usage: experimental, no model call), else sends one tiny Haiku request.
// Safe mode: no hooks, plugins, MCP or CLAUDE.md; no tools; session not saved.
// Prints JSON with this session's context, from its own snapshot (statusline-sessions/<CLAUDE_CODE_SESSION_ID>.json, rewritten
// by the status line on each assistant message); exit 1 if no quota came back.
// --background, for the status line: get_usage only, prints nothing and leaves statusline-input.json to the next render.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { CLAUDE_DIR, creditOf, fetchedFile, quotasFromEvent, quotasFromUsage, readJson, sessionFile, stateFile, withQuotaStamp, writeJsonAtomic } from './lib.mjs';

const background = process.argv[2] === '--background', win = process.platform === 'win32';
// No relative folder of PATH: that would run a file of the project.
const nodeDir = path.dirname(process.execPath), PATH = (process.env.PATH ?? '').split(path.delimiter).filter(path.isAbsolute);
// The status line runs with a minimal PATH on macOS, so also try the usual install spots. npm on Windows only puts scripts on
// PATH, its program is further down.
const names = win ? ['claude.exe', 'node_modules/@anthropic-ai/claude-code/bin/claude.exe'] : ['claude'];
const claude = [path.join(os.homedir(), '.local', 'bin'), ...PATH, nodeDir, '/opt/homebrew/bin', '/usr/local/bin']
  .flatMap(dir => names.map(name => path.join(dir, name)))
  .find(f => { try { fs.accessSync(f, fs.constants.X_OK); return fs.statSync(f).isFile(); } catch { return false; } });
// A claude installed as a script needs node.
process.env.PATH = [...PATH, nodeDir].join(path.delimiter);
process.env.STATUSLINE_REFRESH = '1';
// claude runs in that folder: a relative one would be searched, and made, inside itself.
if (!path.isAbsolute(CLAUDE_DIR)) process.env.CLAUDE_CONFIG_DIR = path.resolve(CLAUDE_DIR);

let failure = 'claude was not found';
// Not in the current folder: -p trusts it without asking, and its settings can run commands.
function ask(args, timeout, wanted, input) {
  if (!claude) return null;
  const res = spawnSync(claude, ['-p', ...args, '--safe-mode', '--tools', '', '--no-session-persistence', '--output-format', 'stream-json', '--verbose'],
    { cwd: CLAUDE_DIR, input, encoding: 'utf8', timeout, killSignal: 'SIGKILL', windowsHide: true });
  failure = `exit ${res.status}${res.error ? `, ${res.error.message}` : ''}`;
  // The status line started this process as the leader of its own group: what a stuck claude started goes with it.
  // Not on any error: a claude that answers without reading its input gives EPIPE. At exit: an answer it gave is saved first.
  if (background && !win && ['ETIMEDOUT', 'ENOBUFS'].includes(res.error?.code)) process.on('exit', () => { try { process.kill(-process.pid, 'SIGKILL'); } catch {} });
  return (res.stdout || '').split('\n').map(l => { try { return JSON.parse(l); } catch { return null; } }).find(e => e?.type === wanted);
}
const request = { type: 'control_request', request_id: 'usage', request: { subtype: 'get_usage', skip_behaviors: true } };
const usage = ask(['--input-format', 'stream-json'], 20000, 'control_response', JSON.stringify(request) + '\n');
let quotas = quotasFromUsage(usage);
const asked = !!quotas;
if (!quotas && background) process.exit(1);
quotas ??= quotasFromEvent(ask(['Reply with: ok', '--model', 'haiku', '--max-turns', '1'], 120000, 'rate_limit_event'));
// Leave nothing behind.
if (!fs.existsSync(process.argv[1])) [quotas, failure] = [null, 'uninstalled meanwhile'];

const session = readJson(sessionFile(process.env.CLAUDE_CODE_SESSION_ID) ?? '');
const context = session?.context_window
  ? { used_percentage: session.context_window.used_percentage, captured_at: session.captured_at }
  : null;

if (!quotas) {
  console.error(`no quota in the response (${failure})`);
  console.log(JSON.stringify({ context }));
  process.exit(1);
}
const now = Math.floor(Date.now() / 1000), last = readJson(fetchedFile());
// An answer that says nothing about the quotas of one model leaves the last ones, with their own time.
const scoped = quotas.model_scoped ? { quotas, at: now } : { quotas: last?.rate_limits, at: last?.model_scoped_captured_at };
// Haiku says nothing about the credits: the last ones stay, with their own time.
const credit = asked ? { extra_usage: creditOf(usage.response.response.rate_limits.extra_usage), extra_usage_captured_at: now }
  : { extra_usage: last?.extra_usage, extra_usage_captured_at: last?.extra_usage_captured_at };
const fetched = { captured_at: now, rate_limits: { ...quotas, model_scoped: scoped.quotas?.model_scoped }, rate_limits_captured_at: now, model_scoped_captured_at: scoped.at, ...credit };
writeJsonAtomic(fetchedFile(), fetched);
if (!background) {
  const state = readJson(stateFile()), { rate_limits, model_scoped_captured_at, extra_usage, extra_usage_captured_at } = withQuotaStamp({ rate_limits: quotas }, state, now, fetched);
  const fresh = { rate_limits, rate_limits_captured_at: now, model_scoped_captured_at, extra_usage, extra_usage_captured_at };
  writeJsonAtomic(stateFile(), { ...state, ...fresh });
  console.log(JSON.stringify({ ...fresh, context }));
}
