// Refreshes the quotas in statusline-input.json with one tiny Haiku request (safe mode: no hooks, plugins,
// MCP or CLAUDE.md; no tools; session not saved), and reports this session's context from its own snapshot
// (statusline-sessions/<CLAUDE_CODE_SESSION_ID>.json, rewritten by the status line on each assistant message).
// Prints JSON; exit 1 if no quota came back.
import { spawnSync } from 'node:child_process';
import { quotasFromEvent, readJson, writeJsonAtomic, stateFile, sessionFile } from './lib.mjs';

const args = ['-p', 'Reply with: ok', '--model', 'haiku', '--safe-mode', '--tools', '', '--max-turns', '1',
  '--no-session-persistence', '--output-format', 'stream-json', '--verbose'];
const res = spawnSync('claude', args, { encoding: 'utf8', timeout: 120000, windowsHide: true });
const event = (res.stdout || '').split('\n').map(l => { try { return JSON.parse(l); } catch { return null; } })
  .find(e => e?.type === 'rate_limit_event');
const quotas = quotasFromEvent(event);

const session = readJson(sessionFile(process.env.CLAUDE_CODE_SESSION_ID) ?? '');
const context = session?.context_window
  ? { used_percentage: session.context_window.used_percentage, captured_at: session.captured_at }
  : null;

if (!quotas) {
  console.error(`no quota in the response (exit ${res.status}${res.error ? `, ${res.error.message}` : ''})`);
  console.log(JSON.stringify({ context }));
  process.exit(1);
}
const now = Math.floor(Date.now() / 1000), file = stateFile();
writeJsonAtomic(file, { ...(readJson(file) || {}), rate_limits: quotas, rate_limits_captured_at: now });
console.log(JSON.stringify({ rate_limits: quotas, rate_limits_captured_at: now, context }));
