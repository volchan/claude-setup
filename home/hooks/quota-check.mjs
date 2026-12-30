// Says when a quota or the context runs high: to Claude with a prompt (UserPromptSubmit), and to the person before an agent
// starts on a model with its own quota (PreToolUse, matcher Agent). Reads what the status line wrote.
// Prints nothing otherwise, and on any failure: a prompt or an agent never waits for this hook to work.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const LEVELS = [95, 85], CONTEXT = 80, OLD = 600;
// The models of the built-in agents that do not follow the session.
const BUILT_IN = { 'claude-code-guide': 'haiku', 'web-fetch': 'haiku', 'statusline-setup': 'sonnet' };

const markdown = dir => { try {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? markdown(path.join(dir, e.name)) : e.name.endsWith('.md') ? [path.join(dir, e.name)] : []);
} catch { return []; } };

// shortcut: agents of --agents, --add-dir and managed settings are not found and count as following the session. Read them here
// if someone runs such an agent on a model with its own quota.
function definition(type, cwd, claudeDir, readJson) {
  const dirs = [], [plugin, name] = type.includes(':') ? [type.split(':')[0], type.split(':').pop()] : [null, type];
  if (plugin) {
    const installed = Object.entries(readJson(path.join(claudeDir, 'plugins', 'installed_plugins.json'))?.plugins ?? {});
    dirs.push(...installed.filter(([id]) => id.startsWith(`${plugin}@`)).flatMap(([, list]) => [list].flat().map(p => path.join(p.installPath, 'agents'))));
  } else {
    for (let dir = cwd; dir; dir = path.dirname(dir)) {
      dirs.push(path.join(dir, '.claude', 'agents'));
      if (fs.existsSync(path.join(dir, '.git')) || dir === path.dirname(dir)) break;
    }
    dirs.push(path.join(claudeDir, 'agents'));
  }
  for (const file of dirs.flatMap(markdown)) {
    let text = '';
    // Reading a device or a pipe would not end.
    try { const stat = fs.statSync(file); if (stat.isFile() && stat.size < 1e6) text = fs.readFileSync(file, 'utf8'); } catch {}
    const head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '';
    const field = key => new RegExp(`^${key}:[ \\t]*["']?([^"'#\\r\\n]*)`, 'm').exec(head)?.[1].trim();
    if (field('name') === name) return { model: field('model') };
  }
  return null;
}

// The order of https://code.claude.com/docs/en/sub-agents.md#choose-a-model
function agentModel({ subagent_type: type = 'general-purpose', model }, session, find) {
  const { CLAUDE_CODE_SUBAGENT_MODEL: set, CLAUDE_CODE_SUBAGENT_MODEL_FORCE: force } = process.env;
  const fallback = set === 'inherit' ? null : set;
  if (type === 'fork') return session;
  if (force === '1') return fallback || session;
  const found = model ? null : find(type), own = model || (found ? found.model : BUILT_IN[type]);
  if (own) return own === 'inherit' ? session : own;
  if (found || !['Explore', 'Plan'].includes(type)) return fallback || session;
  return type === 'Explore' && /fable/i.test(session) ? 'opus' : session;
}

const words = s => `-${String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-')}-`;
// Every version: `Fable` is in `fable`, `claude-fable-5-2` and `Fable 5.2`.
const runsOn = (model, name) => words(model).includes(words(name));

async function check(input) {
  // Nobody is there to answer: claude -p and the Agent SDK (values of app.entrypoint in the monitoring docs).
  if (/^sdk-/.test(process.env.CLAUDE_CODE_ENTRYPOINT ?? '')) return null;
  const event = input.hook_event_name, launch = event === 'PreToolUse';
  // An agent that reports back, not the person.
  if (!launch && /^\s*<task-notification>/.test(input.prompt)) return null;
  // Not on every machine: a person who has their own statusline.sh keeps it. By the path of the command: hooks/ can be a link.
  const { CLAUDE_DIR, fetchedFile, locked, readJson, refreshInBackground, sessionFile, stateFile, withQuotaStamp, writeJsonAtomic } = await import(pathToFileURL(path.join(path.dirname(process.argv[1]), '..', 'statusline', 'lib.mjs')));
  if (!sessionFile(input.session_id)) return null;

  const now = Math.floor(Date.now() / 1000), session = readJson(sessionFile(input.session_id));
  // The quotas belong to the account: the last ones any session received.
  const [last] = [session, readJson(stateFile())].filter(s => s?.rate_limits).sort((a, b) => (b.rate_limits_captured_at ?? 0) - (a.rate_limits_captured_at ?? 0));
  const { rate_limits: limits = {}, rate_limits_captured_at: at, model_scoped_captured_at: scopedAt } = withQuotaStamp({}, last, now, last && readJson(fetchedFile()));
  if (last && now - Math.min(at ?? last.rate_limits_captured_at, scopedAt ?? now) > OLD) refreshInBackground(now);

  const quota = (key, label, w, seen) => ({ key, label, used: w?.used_percentage, resets_at: w?.resets_at ?? null, seen });
  const high = q => { q.level = Number.isFinite(q.used) && LEVELS.find(l => q.used >= l); return q.level; };
  let quotas = (limits.model_scoped ?? []).map(m => quota(`model:${m.display_name}`, m.display_name, m, scopedAt)).filter(high);
  if (launch && !quotas.length) return null;
  const current = input.model ?? `${session?.model?.id} ${session?.model?.display_name}`;
  const model = launch ? agentModel(input.tool_input ?? {}, current, type => definition(type, input.cwd, CLAUDE_DIR, readJson)) : current;
  quotas = quotas.filter(q => runsOn(model, q.label)).map(q => ({ ...q, label: `Weekly ${q.label} quota` }));
  if (!launch) {
    quotas.unshift(...[quota('five_hour', '5-hour quota', limits.five_hour, at), quota('seven_day', 'Weekly quota', limits.seven_day, at)].filter(high));
    const used = session?.context_window?.used_percentage;
    if (Number.isFinite(used) && used >= CONTEXT) quotas.push({ key: 'context', level: CONTEXT, resets_at: null, used });
  }
  // Two sources can round the same reset time differently.
  const unsaid = told => quotas.filter(q => !(told?.[q.key]?.level >= q.level && Math.abs((told[q.key].resets_at ?? 0) - (q.resets_at ?? 0)) < 3600));

  // One file per session. In the sessions folder, with captured_at and these names, so that uninstall removes them.
  const file = sessionFile(`${input.session_id}-told`);
  if (!unsaid(readJson(file)).length) return null;
  const news = locked(`${file}.tmp`, () => {
    const told = readJson(file), list = unsaid(told);
    if (list.length) writeJsonAtomic(file, { ...told, captured_at: now, ...Object.fromEntries(list.map(({ key, level, resets_at }) => [key, { level, resets_at }])) });
    return list;
  });
  if (!news?.length) return null;

  const time = s => new Date(s * 1000).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const values = news.filter(q => q.key !== 'context').map(q => `${q.label}: ${Math.floor(q.used)}% used${q.resets_at ? `, resets ${time(q.resets_at)}` : ''}${now - q.seen > OLD ? ` (measured ${Math.round((now - q.seen) / 60)} min ago)` : ''}.`).join(' ');
  // Text added for Claude only arrives once the agent runs: the person is asked instead, unless their mode refuses every question.
  // In auto mode, their yes here would replace its own check of the agent: Claude asks, and the next launch goes through that check.
  if (launch && input.permission_mode === 'auto') return { hookEventName: event, permissionDecision: 'deny', permissionDecisionReason: `${values} Give the user these values, and launch this agent again only once they confirm.` };
  if (launch && input.permission_mode !== 'dontAsk') return { hookEventName: event, permissionDecision: 'ask', permissionDecisionReason: `${values} Launch this agent, which uses it?` };
  const lines = values ? [`${values} The user has not seen this: they expect the values and reset times first, and ${launch ? 'to confirm before another agent uses this model' : 'the task to start only once they confirm'}. For the current values, run \`node "${path.join(CLAUDE_DIR, 'statusline', 'refresh-usage.mjs')}"\`.`] : [];
  const context = news.find(q => q.key === 'context');
  if (context) lines.push(`Context: ${Math.floor(context.used)}% used. A compaction may happen during a long task: the user expects a warning before one.`);
  return { hookEventName: event, additionalContext: lines.join('\n') };
}

try {
  const hookSpecificOutput = await check(JSON.parse(fs.readFileSync(0, 'utf8')));
  if (hookSpecificOutput) process.stdout.write(JSON.stringify({ hookSpecificOutput }));
} catch {}
