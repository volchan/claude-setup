// What this setup changes in the machine's Claude Code settings.json, resolving every machine-specific path (OS, home,
// node) at install time so the repo itself holds none. Used by install.mjs; the only file that edits settings.json.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

// The name of this setup in file names. Earlier versions wrote OLD_ID in the person's Claude dir: it must stay known, or their
// backups, record and rules would be taken for files of someone else.
export const ID = 'volchan-code', OLD_ID = 'claude-setup';

// Something only the person can fix: exit code 2, and its message is the "ACTION:" line.
export class Action extends Error {}

// For a text to find as it is with a RegExp.
export const literal = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// For a command to paste in a shell.
export const quoted = f => `'${f.replace(/'/g, "'\\''")}'`;

// On Windows, an antivirus or an indexer can hold for a moment what was just written: the rename is tried again for a second.
export function rename(from, to) {
  for (let left = 20; ; left--) {
    try { fs.renameSync(from, to); return; } catch (e) {
      if (process.platform !== 'win32' || !left || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
}

// Stops when p, or the folder it cannot be reached through, belongs to someone else, and says how to take it back.
export function refuseOthers(claudeDir, p) {
  let command;
  try {
    while (!fs.existsSync(p) && p !== path.dirname(p)) p = path.dirname(p);
    const me = process.getuid?.(), stat = fs.statSync(p), real = fs.realpathSync(p), dir = fs.realpathSync(claudeDir), mine = fs.realpathSync(home);
    // With the HOME of someone else, the files are theirs.
    if (!me || stat.uid === me || fs.statSync(mine).uid !== me) return;
    const inHome = f => f.startsWith(`${mine}/`);
    if (inHome(dir) && `${real}/`.startsWith(`${dir}/`)) command = `-R "$(id -un)" ${quoted(dir)}`;
    // A link to their dotfiles. Anything else, such as a file of the system, is not to be taken.
    else if (stat.isFile() && inHome(real)) command = `"$(id -un)" ${quoted(real)}`;
  } catch {}
  if (command) throw new Action(`${p} belongs to another user, for example after a run with sudo. Take it back: sudo chown ${command}, then run ./install.sh again`);
}

const setup = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'settings.json'), 'utf8'));
const win = process.platform === 'win32';
export const slash = p => p.replace(/\\/g, '/');
export const home = slash(os.homedir());
// Where the programs start: it always exists. What they are given is absolute.
export const nodeDir = path.dirname(process.execPath);
const found = new Map();
export const whereIs = cmd => (found.has(cmd) ? found : found.set(cmd, search(cmd))).get(cmd);
// On Windows, a program can also have no extension: a script that Git Bash runs.
const ends = win ? ['', ...(process.env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';')] : [''];
const isProgram = p => { try { fs.accessSync(p, fs.constants.X_OK); return fs.statSync(p).isFile(); } catch { return false; } };
const search = cmd => {
  const p = (process.env.PATH ?? '').split(path.delimiter).filter(path.isAbsolute).flatMap(dir => ends.map(end => path.join(dir, cmd + end))).find(isProgram);
  return p ? slash(p) : null;
};
export const has = cmd => !!whereIs(cmd);

// Optional pieces that only exist on some machines (herdr desktop app, herdr-setup clone).
export const herdr = home + '/.config/herdr-app';
export const hasHerdr = fs.existsSync(herdr);
const openUrl = fs.existsSync(herdr + '/bin/herdr-open-url') ? herdr + '/bin/herdr-open-url' : slash(whereIs('herdr-open-url') ?? herdr + '/bin/herdr-open-url');
// How earlier versions wrote its hook on Windows: PowerShell does not read it.
const oldOpenUrl = `"${slash(process.execPath)}" "${openUrl}" --hook`;
const herdrPlugins = home + '/herdr-setup/claude-plugins';
const marketplaces = { ...setup.marketplaces, ...(fs.existsSync(herdrPlugins) ? { 'herdr-setup': herdrPlugins } : {}) };
// owner/repo#commit, as `claude plugin marketplace add` takes it. Only a whole commit is a pin: a tag or a branch can move.
const split = source => { const [, repo, commit] = /^(.*?)(?:#([0-9a-f]{40}))?$/.exec(source); return { repo, commit }; };
export const marketplaceOf = plugin => plugin.slice(plugin.lastIndexOf('@') + 1);
export const pinOf = marketplace => split(marketplaces[marketplace] ?? '').commit;
const isCommit = ref => /^[0-9a-f]{40}$/.test(ref);
const isRepo = repo => /^\w[\w.-]*\/[\w.-]+$/.test(repo);
// The release of the plannotator CLI that goes with the pin of its plugin, with the sha256 of its program for each system, and its installer
// at that commit, without .sh or .ps1.
export const [plannotatorCli, plannotatorHashes] = Object.entries(setup.plannotatorCli)[0];
export const plannotatorInstaller = `https://raw.githubusercontent.com/${setup.marketplaces.plannotator.replace('#', '/')}/scripts/install`;
// The CLI of plannotator and its installer add this one.
const COMPANION = 'plannotator-run@plannotator';
// What earlier versions added, and this one no longer does: without a record, an uninstall can only list it.
// Settings are [path in settings.json, value], without a value for any. A path is there once for each value it had.
const retired = {
  settings: [
    [['skipWorkflowUsageWarning'], true],
    [['enableWorkflows'], true],
    [['agentPushNotifEnabled'], false],
    [['env', 'CLAUDE_CODE_AUTO_COMPACT_WINDOW'], '400000'],
    [['env', 'CLAUDE_AUTOCOMPACT_PCT_OVERRIDE'], '90'],
    [['env', 'PLANNOTATOR_PORT'], '19432'],
    [['env', 'PLANNOTATOR_PORT'], '0'],
    [['pluginConfigs', 'ponytail@ponytail']],
    [['modelSettings', 'claude-opus-5-5', 'effortLevel'], 'high'],
  ],
  plugins: ['understand-anything@understand-anything', 'conductor@claude-code-workflows', 'tdd-workflows@claude-code-workflows', 'codebase-cleanup@claude-code-workflows', 'claude-hud@claude-hud',
    'coderabbit@claude-plugins-official'],
  marketplaces: ['understand-anything', 'claude-hud'],
  // The hook of rtk, which versions with a record added too: an update takes it out.
  rtk: dir => ({ name: 'rtk', hook: { command: 'rtk hook claude' }, is: h => /^([^;&|]*\/)?rtk(\.exe)? hook claude$/.test(expand(dir, h.command)) }),
};
export const plugins = [...setup.plugins, ...(fs.existsSync(herdrPlugins) ? ['session-bar@herdr-setup'] : [])];

function read(claudeDir) {
  const file = path.join(claudeDir, 'settings.json');
  const stop = why => { throw new Action(`fix ${slash(file)}: ${why}, then run ./install.sh again`); };
  const exists = !!fs.lstatSync(file, { throwIfNoEntry: false });
  // A link to a dotfiles folder stays a link: its target is what gets written.
  let real = file, cur = {}, raw = null;
  if (exists) {
    let text;
    try { real = fs.realpathSync(file); raw = fs.readFileSync(real, 'utf8'); text = raw.replace(/^\uFEFF/, ''); } catch (e) { refuseOthers(claudeDir, real); stop(`it cannot be read (${e.code})`); }
    if (!text.trim()) stop('it is empty, put {} in it or delete it');
    // The parser's own message quotes the file, which may hold tokens: only the place is shown.
    try { cur = JSON.parse(text); } catch (e) { stop(`invalid JSON at ${place(text, e.message)} (comments and trailing commas are not allowed)`); }
    checkShape(cur, stop);
  }
  return { claudeDir, file, real, exists, cur, stop, raw };
}

function place(text, message) {
  let at = Number(/at position (\d+)/.exec(message)?.[1] ?? text.length);
  if (/^Unexpected token(?!.*at position)/s.test(message)) {
    // Recent Node versions give no position here: the shortest start of the file with this error ends on the culprit.
    const bad = n => { try { JSON.parse(text.slice(0, n)); return false; } catch (e) { return e.message.startsWith('Unexpected token'); } };
    let ok = 0;
    while (at - ok > 1) { const mid = (ok + at) >> 1; if (bad(mid)) at = mid; else ok = mid; }
    at -= 1;
  }
  const lines = text.slice(0, at).split('\n');
  return `line ${lines.length}, column ${lines[lines.length - 1].length + 1}`;
}

// What to do with settings.json: text is its new content, null to remove it.
function change({ claudeDir, file, real, exists, stop, raw }, text, reading) {
  // Never through a link when removing.
  if (text === null && exists && real !== file && fs.lstatSync(file).isSymbolicLink()) text = '{}\n';
  const changed = text !== raw;
  if (changed && exists && !reading) {
    try {
      fs.accessSync(real, fs.constants.W_OK);
      fs.accessSync(path.dirname(real), fs.constants.W_OK);
    } catch { refuseOthers(claudeDir, real); refuseOthers(claudeDir, path.dirname(real)); stop('it is read-only, make it and its folder writable'); }
  }
  return {
    changed,
    exists,
    goes: changed && text === null,
    // Saves settings.json in this folder, once per run.
    backup(folder) {
      const copy = path.join(folder, 'settings.json');
      if (!exists || fs.existsSync(copy)) return;
      fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
      fs.copyFileSync(real, copy);
    },
    write() {
      if (!changed) return;
      if (text === null) { fs.rmSync(real); return; }
      // It may hold tokens: the file keeps its rights, a new one is private.
      const rights = exists ? fs.statSync(real).mode & 0o777 : 0o600;
      const tmp = `${real}.${ID}-tmp`;
      fs.rmSync(tmp, { force: true });
      try {
        fs.writeFileSync(tmp, text, { mode: rights, flag: 'wx' });
        fs.chmodSync(tmp, rights);
        rename(tmp, real);
      } catch (e) {
        fs.rmSync(tmp, { force: true });
        throw e;
      }
    },
  };
}
const json = o => JSON.stringify(o, null, 2) + '\n';

const LISTS = ['allow', 'ask', 'deny'];
// The name of a permission rule in the record.
const ruleKey = (list, rule) => `permissions.${list} ${rule}`;

function isObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

function checkShape(cur, stop) {
  const object = (v, where) => isObject(v) || stop(`${where} must be an object {…}`);
  const array = (v, where) => Array.isArray(v) || stop(`${where} must be a list […]`);
  object(cur, 'the whole file');
  for (const k of ['env', 'permissions', 'hooks', 'enabledPlugins', 'statusLine', 'modelSettings']) if (cur[k] != null) object(cur[k], k);
  for (const [model, v] of Object.entries(cur.modelSettings ?? {})) if (v != null) object(v, `modelSettings.${model}`);
  for (const list of LISTS) if (cur.permissions?.[list] != null) array(cur.permissions[list], `permissions.${list}`);
  for (const [ev, list] of Object.entries(cur.hooks ?? {})) {
    array(list, `hooks.${ev}`);
    list.forEach((m, i) => {
      object(m, `hooks.${ev}[${i}]`);
      array(m.hooks, `hooks.${ev}[${i}].hooks`);
      m.hooks.forEach((h, j) => object(h, `hooks.${ev}[${i}].hooks[${j}]`));
    });
  }
}

export function doctor(claudeDir, claude) {
  const { cur } = read(claudeDir);
  const hooks = JSON.stringify(cur.hooks || {});
  let lang = null;
  try { lang = fs.readFileSync(path.join(claudeDir, 'statusline', 'lang'), 'utf8').trim(); } catch {}
  return {
    os: process.platform,
    claude_dir: slash(path.resolve(claudeDir)),
    // install.sh knows which `claude` runs here: in WSL, PATH may hold the Windows one.
    tools: Object.fromEntries(['git', 'claude', 'plannotator'].map(t => [t, t === 'claude' ? !!claude : has(t)])),
    herdr_app: hasHerdr,
    herdr_setup_clone: fs.existsSync(herdrPlugins),
    statusline: /\/statusline\/(statusline\.sh|e-cadre\.mjs)/.test(cur.statusLine?.command),
    statusline_lang: lang,
    // What the person set, or this setup for them.
    claude_lang: languageName(cur.language) || null,
    design_gate_hook: /herdr-design-gate\.(mjs|sh)/.test(hooks),
    quota_hook: hooks.includes('quota-check.mjs'),
    stdin_hook: hooks.includes('close-stdin.mjs'),
    plugins_enabled: plugins.filter(p => cur.enabledPlugins?.[p]).length + '/' + plugins.length,
    missing_plugins: plugins.filter(p => !cur.enabledPlugins?.[p]),
  };
}

// Versions before the Node one wrote OLD_GATE, which needs sh.
const GATE = 'hooks/herdr-design-gate.mjs', OLD_GATE = 'hooks/herdr-design-gate.sh', QUOTA = 'hooks/quota-check.mjs', STDIN = 'hooks/close-stdin.mjs', NEWER = 'hooks/volchan-new-version-notice.mjs', NOTIFY = 'hooks/volchan-notify.mjs', GUARD = 'hooks/volchan-secret-guard.mjs';
// The status line runs DRAWS. LINE finds node first, with bash, which not every Windows has.
const LINE = 'statusline/statusline.sh', DRAWS = 'statusline/e-cadre.mjs';
export const lineScript = win ? DRAWS : LINE;
// Whether a command only runs this script of this setup: the one of this Claude dir, or of another one that moved or was
// copied here. A script of the person with the same name is still there, without this setup next to it.
function runs(dir, command, script) {
  const p = scriptOf(dir, command);
  if (p === `${dir}/${script}`) return true;
  if (!p.endsWith(`/${script}`) || !/^(\/|[a-z]:\/)[^$`]*$/i.test(p) || !/^((ba)?sh )?("[^"]*"|'[^']*'|[^\s"';&|<>()])+$/.test(command)) return false;
  if (fs.existsSync(p)) return fs.existsSync(p.slice(0, -script.length) + 'statusline/e-cadre.mjs');
  // Gone: the hooks have a name of their own. A status line must be written the way this setup does.
  return ![LINE, DRAWS].includes(script) || /^(bash )?"/.test(command);
}
// The same for a status line. Elsewhere, someone whose line runs DRAWS chose to, unless it comes from a Windows.
function runsLine(dir, command) {
  const [direct] = nodeRun({ command });
  return runs(dir, command, LINE) || (runs(dir, direct, DRAWS) && (win || /^[a-z]:/i.test(scriptOf(dir, direct))));
}
// The quotes of the command go first, not one of a folder: a home can hold one.
const expand = (dir, command) => slash(String(command ?? '')).replace(/"([^"]*)"|'([^']*)'/g, (_, a, b) => a ?? b).replace(/\$(CLAUDE_CONFIG_DIR|\{CLAUDE_CONFIG_DIR(:-[^}]*)?\})/g, () => dir)
  .replace(/\$\{?HOME\}?|~(?=\/)/g, () => home);
// Between double quotes, as in the commands below, a shell expands these characters of a path or ends the quotes there.
export const breaksQuotes = p => /[$`"]/.test(p);
const opensArtifacts = fs.existsSync(openUrl) && !breaksQuotes(openUrl);
const scriptOf = (dir, command) => expand(dir, command).replace(/^(ba)?sh /, '');
// What a hook runs, as one shell line. With args, Claude Code starts the program without a shell.
const lineOf = h => [h.command, ...(Array.isArray(h.args) ? h.args.map(a => (/^[\w./:-]+$/.test(a) ? a : `"${a}"`)) : [])].join(' ');
// The same to compare and to record: a hook with args is never equal to one without.
const formOf = h => (h?.args === undefined ? h?.command : JSON.stringify([h.command, h.args]));
// The program that a hook of herdr-open-url calls.
const openerOf = (dir, h) => expand(dir, /("[^"]*"|'[^']*'|\S+) --hook$/.exec(lineOf(h))?.[1]);
// Makes h run what `from` runs.
function setForm(h, from) {
  for (const k of ['command', 'args']) if (from[k] === undefined) delete h[k]; else h[k] = structuredClone(from[k]);
}
// The script that a hook runs with node, as written there, and the word after it.
const nodeRun = h => /^(?:PATH="[^"]*" )?node (.+?)(?: (prompt|agent|bash|powershell))?(?: \|\| exit 0)?$/.exec(lineOf(h))?.slice(1) ?? [];

// What this setup sets on this machine: [path in settings.json, value].
const leaves = (o, at = []) => Object.entries(o).flatMap(([k, v]) => (isObject(v) ? leaves(v, [...at, k]) : [[[...at, k], v]]));
const { permissions: rules, ...values } = setup.settings;
// On Windows, some credentials have another place.
const permissions = { ...rules, deny: [...rules.deny, ...(win ? setup.windows.deny : [])] };
// all: also what only other machines get. Artifacts open in herdr by its hook, so not by themselves.
const ours = all => leaves({ ...values, env: { ...values.env, ...(all || opensArtifacts ? { CLAUDE_CODE_ARTIFACT_AUTO_OPEN: '0' } : {}), ...(all || fs.existsSync(openUrl) ? { PLANNOTATOR_BROWSER: win ? openUrl + '.vbs' : openUrl } : {}) } });
// A hook that runs this script with node. On Windows without a shell: Claude Code takes PowerShell there when Git Bash is missing, and
// no line does the same in both. Elsewhere PATH can be minimal (macOS): the folders are those of the status line, in its order. An
// empty one must not add the current folder.
const withNode = (script, words = [], end = '') => ({ type: 'command', ...(win ? { command: 'node', args: [script, ...words] }
  : { command: [`PATH="\${PATH:+$PATH:}$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin" node "${script}"`, ...words].join(' ') + end }) });
// Its hooks. `is` recognises one that does the same job, however it is written. script: the one of this setup that it runs, and `ran`
// gives, from the hook, the command and the script it can be: [[command, script]]. all: also the retired one.
const ourHooks = (dir, all) => [
  all && retired.rtk(dir),
  // Its exit code 2 blocks: without node or the script, it is another one, and the agent starts.
  (all || hasHerdr) && { name: 'herdr-design-gate', script: GATE, event: 'PreToolUse', matcher: 'Agent', hook: withNode(`${dir}/${GATE}`),
    ran: h => [[lineOf(h), OLD_GATE], [nodeRun(h)[0], GATE]] },
  (all || opensArtifacts) && { name: 'herdr-open-url', event: 'PostToolUse', matcher: 'Artifact|mcp__.*artifacts.*__(publish_version|publish_files|edit_version|create_from_type)',
    hook: { type: 'command', ...(win ? { command: 'node', args: [openUrl, '--hook'] } : { command: `"${openUrl}" --hook` }), timeout: 5 },
    // Ours goes first: its folder can hold a & or a ;.
    is: h => /^([^;&|]*[/ ])?herdr-open-url --hook$/.test(expand(dir, lineOf(h)).replace(openUrl, 'herdr-open-url')) },
  // The last word tells the two apart: a hook is found by its command, whatever its event. Without node or the script, the prompt or
  // the agent goes on.
  ...[['prompt', 'UserPromptSubmit'], ['agent', 'PreToolUse', 'Agent']].map(([when, event, matcher]) => ({ name: `quota-check.${when}`, script: QUOTA, event, matcher,
    hook: { ...withNode(`${dir}/${QUOTA}`, [when], ' || exit 0'), timeout: 5 },
    ran: h => { const [script, word] = nodeRun(h); return word === when ? [[script, QUOTA]] : []; } })),
  // Not on Windows: there, PowerShell would lose the variables that the hooks of the person keep for its commands.
  (all || !win) && { name: 'close-stdin', script: STDIN, event: 'SessionStart', hook: { ...withNode(`${dir}/${STDIN}`, [], ' || exit 0'), timeout: 5 },
    ran: h => { const [script, word] = nodeRun(h); return word ? [] : [[script, STDIN]]; } },
  { name: 'new-version', script: NEWER, event: 'SessionStart', matcher: 'startup', hook: { ...withNode(`${dir}/${NEWER}`, [], ' || exit 0'), timeout: 5 },
    ran: h => { const [script, word] = nodeRun(h); return word ? [] : [[script, NEWER]]; } },
  // The types where something waits for the person, and idle_prompt: a minute after the end of a turn, when they typed nothing since.
  { name: 'notify', script: NOTIFY, event: 'Notification', matcher: 'permission_prompt|elicitation_dialog|elicitation_url_dialog|agent_needs_input|quota_auto_resume_stale|idle_prompt',
    hook: { ...withNode(`${dir}/${NOTIFY}`, [], ' || exit 0'), timeout: 5 },
    ran: h => { const [script, word] = nodeRun(h); return word ? [] : [[script, NOTIFY]]; } },
  // One for each shell tool: `if`, which keeps it from starting for a command without git, names one tool.
  ...[['bash', 'Bash'], ...(all || win ? [['powershell', 'PowerShell']] : [])].map(([shell, tool]) => ({ name: `secret-guard.${shell}`, script: GUARD, event: 'PreToolUse', matcher: tool,
    hook: { ...withNode(`${dir}/${GUARD}`, [shell], ' || exit 0'), if: `${tool}(git *)`, timeout: 5 },
    ran: h => { const [script, word] = nodeRun(h); return word === shell ? [[script, GUARD]] : []; } })),
].filter(Boolean).map(o => ({ is: h => o.ran(h).some(([command, script]) => runs(dir, command, script)), ...o }));

// Takes hooks out of the lists of settings.json. Gives the events it changed, or nothing.
function dropHooks(H, unwanted) {
  const events = [];
  for (const [ev, list] of Object.entries(H)) {
    const left = list.map(m => ({ ...m, hooks: m.hooks.filter(h => !unwanted(h, m, ev)) }));
    if (JSON.stringify(left) === JSON.stringify(list)) continue;
    H[ev] = left.filter((m, i) => m.hooks.length || !list[i].hooks.length);
    events.push(ev);
  }
  return events.length ? events : null;
}

// Each hook of the lists of settings.json, and whether one is in another such list.
const flat = H => Object.entries(H ?? {}).flatMap(([ev, list]) => list.flatMap(({ hooks, ...m }) => hooks.map(h => ({ ev, m, h, id: JSON.stringify([ev, m, h]) }))));
const among = (list, { id }) => list.some(x => x.id === id);

// The language of the answers of Claude, as settings.json has it: free text, which Claude Code gives to Claude as it is. This setup
// writes one only when the person says which. A name for a file and for the screen: no control character, 30 characters at most.
export const LANGUAGE_SIGNS = /[\p{L}\p{M} '()-]/u;
export function languageName(text) {
  const name = [...String(text ?? '').normalize('NFC').replace(/\p{C}/gu, '').trim()].slice(0, 30).join('').trim();
  return [['english', /^(en|english)$/i], ['french', /^(fr|french|français)$/i]].find(([, is]) => is.test(name))?.[0] ?? name;
}

// The names --take knows here. A name also stands for everything under it, such as `env`.
export const settingKeys = () => [...ours().map(([at]) => at.join('.')), 'statusLine', ...ourHooks('').map(h => `hooks.${h.name}`)];
// The value this setup gives, when it is short and simple: never a path or a command.
const short = v => (/^[\w.-]{1,20}$/.test(v) ? v : undefined);
export const simpleValue = key => short(ours().find(([at]) => at.join('.') === key)?.[1]);
export const covers = (name, key) => name === 'all' || key === name || key.startsWith(`${name}.`);

// What the person set wins, except for the keys in `take`. Nothing is written before `backup` and `write`.
// before: the settings of the manifest. ourScript: whether a script is this setup's, or will be.
// first: no version that keeps a record or an original backup ran here.
// wrote: the one of theirs.json. theirs: settings.json without this setup, from theirSettings.
// keeps: whether a file is still in the Claude dir after this run. reading: only to know, so a file that cannot be written is fine.
// claudeLang: the language of the answers, when the person gave it.
export function plan(claudeDir, { ourScript, keeps, take, before, first, wrote: pending = {}, theirs, reading, claudeLang }) {
  const source = read(claudeDir), { exists, cur } = source;
  // Without the file, it starts again: that is not a choice about each setting.
  if (!exists) before = new Map();
  const dir = slash(path.resolve(claudeDir));
  const said = [], added = [], updated = [], kept = [], differ = [], out = structuredClone(cur), record = new Map(before);
  const taken = key => key === 'language' || take.some(name => covers(name, key));

  // One thing this setup sets. mine: what the person has, undefined for nothing. isOurs: it can be updated.
  // The record says that it was offered, and what this setup wrote as long as it is still there: never a value of the person.
  const settle = (key, mine, value, put, { isOurs, shown = key, quiet } = {}) => {
    const last = mine != null && pending[key] === mine ? { wrote: mine } : before.get(key), wrote = mine != null && last?.wrote === mine;
    record.set(key, wrote ? last : {});
    if (mine === value) return;
    if (taken(key) || (mine === undefined ? !last : isOurs ?? wrote)) {
      put(value);
      record.set(key, { wrote: value });
      (mine === undefined ? added : updated).push(shown);
    } else if (mine !== undefined) {
      differ.push(key);
      if (!quiet && (!last || last.wrote !== undefined)) kept.push(key);
    }
  };

  // What an earlier version wrote is the person's once they changed it, also when they set it back.
  for (const [key, at] of everSet()) {
    const last = before.get(key);
    if (last && get(cur, at) !== last.wrote) record.set(key, {});
  }

  // With the choice of the person, when it is known.
  const hidden = new Map();
  // This variable beats the setting, which would only be noise.
  if ('CLAUDE_CODE_AUTO_COMPACT_WINDOW' in (cur.env ?? {})) hidden.set('autoCompactWindow');
  // This one is the person's choice of model, and the setting would hide it.
  if ('ANTHROPIC_DEFAULT_MODEL' in { ...process.env, ...cur.env }) hidden.set('model');
  // Older Claude Code versions saved this choice in .claude.json, where any value in settings.json hides it.
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(path.join(process.env.CLAUDE_CONFIG_DIR ? claudeDir : home, '.claude.json'), 'utf8')); } catch {}
  if (saved?.theme != null) hidden.set('theme', saved.theme);

  for (const [at, value] of ours()) {
    const key = at.join('.');
    // Something else than an object on the way there, such as "env": null, is a value of theirs too.
    const mine = at.reduce((o, k) => (o === undefined ? o : isObject(o) ? o[k] : null), cur);
    if (hidden.has(key) && !taken(key)) {
      if (mine !== value && hidden.get(key) !== value) differ.push(key);
      continue;
    }
    settle(key, mine, value, () => {
      let o = out;
      for (const k of at.slice(0, -1)) o = isObject(o[k]) ? o[k] : (o[k] = {});
      o[at[at.length - 1]] = value;
    }, { shown: `${key}=${value}` });
  }

  // A run that stopped had it from the person too. Their own spelling of the same language stays.
  const chosen = claudeLang ?? (before.has('language') ? undefined : pending.language), last = pending.language ?? before.get('language')?.wrote;
  const theirLanguage = cur.language === last ? undefined : languageName(cur.language) || undefined;
  if (chosen) {
    const value = languageName(cur.language) === chosen ? cur.language : chosen;
    settle('language', cur.language, value, () => { out.language = value; }, { shown: `language=${value}` });
  } else if (before.has('language') && cur.language !== last) record.set('language', {});

  const had = cur.permissions?.allow ?? [];
  // Every version that added these rules also left one of these two. Without them, or later on, such a rule is the person's.
  const older = first && (fs.existsSync(`${dir}/statusline/e-cadre.mjs`) || Object.values(cur.hooks ?? {}).flat().some(m => m.hooks.some(h => runs(dir, h.command, OLD_GATE))));
  const oldRules = older ? had.filter(r => setup.retired.allow.includes(r)) : [];
  const rules = { ...cur.permissions };
  if (oldRules.length) {
    rules.allow = had.filter(r => !oldRules.includes(r));
    if (!rules.allow.length) delete rules.allow;
    said.push(`removed the permission rules an earlier version of this setup added: ${oldRules.join(', ')}`);
  }

  if (ourScript(LINE)) {
    const line = cur.statusLine === undefined ? undefined : cur.statusLine?.command ?? null;
    settle('statusLine', line, `${win ? 'node' : 'bash'} "${dir}/${lineScript}"`, command => { out.statusLine = { ...cur.statusLine, type: 'command', command }; },
      { isOurs: runsLine(dir, line) });
  } else if (taken('statusLine')) {
    said.push('note: your own statusline/statusline.sh is kept, so statusLine is not changed. ./install.sh --replace takes both, with every file and setting of this setup');
  }

  const H = structuredClone(cur.hooks ?? {});
  // Says whether something went.
  const drop = unwanted => {
    const emptied = dropHooks(H, unwanted);
    emptied?.filter(ev => !H[ev].length).forEach(ev => delete H[ev]);
    return !!emptied;
  };
  // caveman's plugin brings its own hooks: the copies its older installer put in this Claude dir made them run twice.
  const cavemanCopy = h => /^(?:[^;&|]*\/)?node(?:\.exe)? (.*)$/.exec(expand(dir, h.command))?.[1].replace(/caveman-(activate|mode-tracker)\.js$/, '') === `${dir}/hooks/`;
  if (cur.enabledPlugins?.['caveman@caveman']) drop(cavemanCopy);
  // Not the person's choice: with herdr, it comes back.
  if (!hasHerdr && drop(ourHooks(dir, true).find(({ script }) => script === GATE).is)) record.delete('hooks.herdr-design-gate');
  // Each such hook that this setup added goes, or is again the one of the person that it replaced. Says whether there was one.
  const takeBack = (is, stays = () => false) => {
    const those = hooks => flat(hooks).filter(x => is(x.h)), had = those(theirs?.hooks), added = theirs === undefined ? [] : those(H).filter(x => !among(had, x) && !stays(x.h));
    for (const { h } of added) {
      const replaced = had.find(x => !among(flat(H), x));
      if (replaced) setForm(h, replaced.h);
      else drop(x => x === h);
    }
    return added.length > 0;
  };
  const dropsRtk = takeBack(retired.rtk(dir).is);
  record.delete('hooks.rtk');
  // Nor is a herdr-open-url that is gone: what this setup added for it goes, and comes back with it. One that is not on this PATH is still there.
  const gone = [];
  if (theirs !== undefined && !fs.existsSync(openUrl)) {
    const { is } = ourHooks(dir, true).find(({ name }) => name === 'herdr-open-url'), works = h => fs.existsSync(openerOf(dir, h)), here = ours().map(([at]) => at.join('.'));
    if (takeBack(is, works)) gone.push('hooks.herdr-open-url');
    const browser = String(get(cur, ['env', 'PLANNOTATOR_BROWSER'])).replace(/\.vbs$/, ''), opens = /\/herdr-open-url[^/]*$/.test(browser) && fs.existsSync(browser);
    // CLAUDE_CODE_ARTIFACT_AUTO_OPEN: earlier versions also set it without herdr-open-url, and there it stays. The record of the hook tells.
    const staysOff = opens || !before.has('hooks.herdr-open-url') || flat(H).some(({ h }) => is(h) && works(h));
    for (const [at] of ours(true)) {
      const key = at.join('.'), mine = get(cur, at), had = get(theirs, at);
      if (here.includes(key) || mine === had || (key === 'env.PLANNOTATOR_BROWSER' ? opens : staysOff)) continue;
      set(out, at, had);
      gone.push(key);
    }
    if (isEmpty(out.env) && !isEmpty(cur.env) && !isObject(theirs?.env)) set(out, ['env'], theirs?.env);
    gone.forEach(key => record.delete(key));
  }
  // The quota hook reads what the status line of this setup writes: it only comes with it.
  const measures = ourScript(LINE) && ourScript(QUOTA) && runsLine(dir, out.statusLine?.command);
  if (!measures && take.some(name => name.startsWith('hooks.quota-check'))) said.push('note: the quota hook only comes with the status line of this setup, which writes what it reads: take statusLine too');
  for (const { name, script, ran, event, matcher, hook, is } of ourHooks(dir).filter(({ script }) => (script === QUOTA ? measures : ![STDIN, NEWER, NOTIFY, GUARD].includes(script) || ourScript(script)))) {
    const seen = new Set();
    // Older installs could leave several that only differ in how the command is written: the first one stays.
    drop((h, m, ev) => {
      if (!is(h)) return false;
      const job = script ?? JSON.stringify([ev, { ...m, hooks: 0 }, { ...h, command: 0, args: 0 }]);
      return seen.has(job) || !seen.add(job);
    });
    const found = Object.values(H).flat().flatMap(m => m.hooks).find(is);
    if (script === NOTIFY && !found && !before.has('hooks.notify') && !taken('hooks.notify') && H[event]?.some(m => m.hooks.length)) {
      // Offered, so said once.
      record.set('hooks.notify', {});
      said.push('note: you have a hook of your own for Notification, so hooks.notify is not added: Claude would alert you twice. To add it, run ./install.sh --take hooks.notify');
      continue;
    }
    let isOurs;
    if (found && script) {
      const here = file => ran(found).some(([command, f]) => f === file && scriptOf(dir, command) === `${dir}/${file}`);
      // The person can have changed the command, such as its PATH, or the old gate itself. On Windows, a line with a PATH only works in Git Bash.
      if (here(OLD_GATE) && keeps(OLD_GATE)) isOurs = false;
      else if (!here(script) || (win && /^PATH=/.test(found.command))) isOurs = true;
    } else if (found && win && found.command === oldOpenUrl) isOurs = true;
    settle(`hooks.${name}`, cur.hooks === null ? null : formOf(found), formOf(hook), () => {
      if (found) setForm(found, hook);
      else (H[event] ??= []).push({ matcher, hooks: [hook] });
    }, { isOurs, quiet: !!found });
  }

  if (Object.keys(H).length || isObject(cur.hooks)) out.hooks = H;
  if ((dropsRtk || gone.includes('hooks.herdr-open-url')) && isEmpty(H) && !theirs?.hooks) delete out.hooks;

  // A rule goes at the end of its list, unless the person has it in any list or deleted it.
  const newRules = { allow: [], ask: [], deny: [] };
  for (const [list, all] of Object.entries(permissions)) for (const rule of all) {
    const key = ruleKey(list, rule), isHere = !!rules[list]?.includes(rule), last = isHere && pending[key] ? { wrote: true } : before.get(key);
    const adds = !last && cur.permissions !== null && rules[list] !== null && !LISTS.some(l => rules[l]?.includes(rule));
    record.set(key, adds || (isHere && last?.wrote) ? { wrote: true } : {});
    if (!adds) continue;
    rules[list] = [...(rules[list] ?? []), rule];
    // Without the name of the tool, to read.
    newRules[list].push(rule.replace(/^\w+\((.*)\)$/, '$1'));
  }
  if (!isEmpty(rules)) out.permissions = rules;
  else if (oldRules.length) delete out.permissions;

  const named = Object.entries({ allow: 'allow', ask: 'ask before', deny: 'refuse the usual ways of reading' }).filter(([list]) => newRules[list].length)
    .map(([list, verb]) => `${verb} ${newRules[list].join(', ')}`);
  if (named.length) said.push(`note: permission rules added: ${named.join('; ')}. To remove one, delete it in settings.json: it stays that way`);
  if (added.length) said.push(`note: settings of this setup added where you had none: ${added.join(', ')}. To refuse one, change it or delete it in settings.json: it stays that way`);
  if (added.includes('hooks.new-version')) said.push('note: hooks.new-version asks GitHub at most once a day for a newer version of this setup. VOLCHAN_CODE_NO_VERSION_CHECK=1 under env in settings.json turns it off');
  if (updated.length) said.push(`note: settings updated to the value of this setup: ${updated.join(', ')}`);
  if (kept.length) said.push(`kept: your own ${kept.join(', ')}. To take the value of this setup, run ./install.sh --take ${kept.join(',')}`);

  const settings = change(source, JSON.stringify(out) === JSON.stringify(cur) ? source.raw : json(out), reading);
  if (settings.changed) said.push(`settings merged into ${slash(source.file)}`);

  const same = k => JSON.stringify(cur[k]) === JSON.stringify(out[k]), roots = [...ours().map(([at]) => at[0]), ...everSet().filter(([key]) => record.get(key)?.wrote !== undefined).map(([, at]) => at[0]), 'statusLine', ...(cur.language === last ? ['language'] : []), ...differ.map(key => key.split('.')[0])];
  const theirPlugins = Object.keys(cur.enabledPlugins ?? {}).filter(p => !plugins.includes(p)).length;
  return {
    ...settings,
    said,
    record,
    added,
    updated,
    rules: newRules,
    removed: oldRules,
    // The names of the settings that went with herdr-open-url.
    gone,
    // The names of the values of the person that stay where this setup has its own, and how many settings and plugins it has nothing about.
    differ,
    // Those said to be kept: at the first install, and when they change.
    kept,
    // A value to show, when it is short and simple.
    value: key => short(leaves(cur).find(([at]) => at.join('.') === key)?.[1]),
    // The language of the answers from now on, and the one of the person.
    language: languageName(out.language),
    theirLanguage,
    theirs: { settings: Object.keys(cur).filter(k => (['permissions', 'hooks'].includes(k) ? theirs?.[k] !== undefined : same(k)) && !roots.includes(k) && !['enabledPlugins', 'extraKnownMarketplaces'].includes(k)).length, plugins: theirPlugins },
    empty: isEmpty(cur),
    hooks: out.hooks ?? null,
    // The top level keys that `write` changes.
    keys: Object.keys({ ...cur, ...out }).filter(k => !same(k)),
    enabled: plugin => !!cur.enabledPlugins?.[plugin],
    dropsRtk,
  };
}

const get = (o, at) => at.reduce((v, k) => (isObject(v) && Object.hasOwn(v, k) ? v[k] : undefined), o);
function set(o, at, value) {
  const parent = get(o, at.slice(0, -1)), last = at[at.length - 1];
  if (!isObject(parent)) return;
  if (value === undefined) delete parent[last];
  else parent[last] = structuredClone(value);
}
const isEmpty = v => v !== null && typeof v === 'object' && !Object.keys(v).length;

// What an uninstall takes back when the record says this setup wrote it: what it sets, and what earlier versions did. [name, path]
const everSet = () => [...new Map([...retired.settings, ...ours(true)].map(([at]) => [at.join('.'), at]))];

// theirs.json: { settings: settings.json as it would be without this setup, null for no file,
//   hooks: its hooks as this setup left them,
//   wrote: { "<name>": <value> }, the values in the manifest: saved before settings.json changes, for a run that stops midway,
//   folders: [<those this setup made>] }
// It holds values of the person: only they can read it.
export function readTheirs(file) {
  try {
    const { settings, hooks, wrote, folders } = JSON.parse(fs.readFileSync(file, 'utf8'));
    const stop = why => { throw new Error(why); };
    if (settings === undefined) stop('no settings');
    checkShape(settings ?? {}, stop);
    checkShape({ hooks }, stop);
    return { settings, hooks, wrote: isObject(wrote) ? wrote : {}, folders: Array.isArray(folders) ? folders : undefined };
  } catch { return null; }
}

// settings.json without what this setup wrote in it: each value that is still the one it wrote goes, or is the person's again.
// theirs: the last theirs.json. before: the settings of the manifest. ourScript: whether a script is this setup's.
// ourTheme: whether a theme is this setup's: chosen by the person, it hides the one they had before.
// untracked: no version that keeps a record ran here. theirRtk: from hadRtk. plugins, marketplaces: those to take out as well.
function without(dir, cur, { settings, hooks: left, wrote }, before, { ourScript, ourTheme, untracked, theirRtk, plugins = [], marketplaces = [] }) {
  const out = structuredClone(cur), theirs = settings ?? {}, keys = [], given = [];
  let rules = 0;
  const written = (key, v) => v != null && (before.get(key)?.wrote === v || wrote?.[key] === v);
  const runsHere = (command, script) => ourScript(script) && scriptOf(dir, command) === `${dir}/${script}`;
  const back = (key, at, value) => { set(out, at, value); keys.push(key); if (value !== undefined) given.push(key); };

  for (const [key, at] of [...everSet(), ['language', ['language']]]) if (written(key, get(cur, at)) || (key === 'theme' && ourTheme(cur.theme))) back(key, at, get(theirs, at));

  // Versions without a record wrote this line and these hooks too.
  const line = cur.statusLine?.command, older = !written('statusLine', line) && (runsHere(line, LINE) || (win && runsHere(nodeRun({ command: line })[0], DRAWS)));
  if (older || written('statusLine', line)) {
    const { type, command, ...rest } = cur.statusLine, had = theirs.statusLine;
    back('statusLine', ['statusLine'], isObject(had) ? { ...had, ...rest } : had);
  }

  // An update that removes the rtk hook takes it out of the record: one that comes later is the person's.
  const all = ourHooks(dir, true), maybeRtk = !theirRtk && (!before.size || before.has('hooks.rtk'));
  const nameOf = h => all.find(({ name, ran, hook, is }) => is(h) && (written(`hooks.${name}`, formOf(h)) ||
    (ran ? ran(h).some(run => runsHere(...run)) : older && [formOf(hook), ...(win ? [oldOpenUrl] : [])].includes(formOf(h)) && (name !== 'rtk' || maybeRtk))))?.name;
  const now = flat(cur.hooks), had = flat(theirs.hooks);
  if (left !== undefined && isDeepStrictEqual(cur.hooks ?? null, left) && now.every(x => nameOf(x.h) || among(had, x))) {
    set(out, ['hooks'], theirs.hooks);
  } else {
    // The person changed the hooks since, or an older version did not record them: each command this setup replaced comes back,
    // then the hooks it took away, when that is known.
    const twins = flat(out.hooks).map(({ h }) => {
      const name = nameOf(h), twin = name && had.find(x => all.find(o => o.name === name).is(x.h));
      if (twin) setForm(h, twin.h);
      return twin;
    });
    for (const x of left === undefined ? [] : had) {
      if (twins.includes(x) || among(flat(left), x) || among(now, x)) continue;
      out.hooks = { ...out.hooks, [x.ev]: [...(get(out, ['hooks', x.ev]) ?? []), { ...x.m, hooks: [x.h] }] };
    }
  }
  keys.push(...new Set(now.map(x => nameOf(x.h)).filter(Boolean).map(name => `hooks.${name}`)));
  // Not one of theirs that runs a script this setup put in place of their own.
  dropHooks(out.hooks ?? {}, (h, { hooks, ...m }, ev) => nameOf(h) && !among(had, { id: JSON.stringify([ev, m, h]) }));

  for (const list of LISTS) {
    const all = get(out, ['permissions', list]);
    if (!Array.isArray(all)) continue;
    const kept = all.filter(r => get(theirs, ['permissions', list])?.includes(r) || !(written(ruleKey(list, r), true) || (list === 'allow' && older && untracked && setup.retired.allow.includes(r))));
    if (kept.length === all.length) continue;
    set(out, ['permissions', list], kept);
    keys.push(`permissions.${list}`);
    rules += all.length - kept.length;
  }

  for (const p of plugins) delete out.enabledPlugins?.[p];
  for (const m of marketplaces) delete out.extraKnownMarketplaces?.[m];

  // What this empties goes too, unless the person had it. Claude Code leaves the last two empty.
  const groups = [...everSet().flatMap(([, at]) => at.slice(1).map((_, i) => at.slice(0, i + 1))), ...Object.keys(out.hooks ?? {}).map(ev => ['hooks', ev]),
    ...LISTS.map(list => ['permissions', list]), ['permissions'], ['hooks'], ['enabledPlugins'], ['extraKnownMarketplaces']].sort((a, b) => b.length - a.length);
  for (const at of groups) {
    const value = get(theirs, at);
    if (isEmpty(get(out, at)) && (!isEmpty(get(cur, at)) || (settings !== undefined && /^(enabledP|extraK)/.test(at[0]))) && (value == null || typeof value !== 'object')) set(out, at, value);
  }
  return { out, keys, given, rules };
}

// The settings of the next theirs.json. how: see `without`.
export function theirSettings(claudeDir, theirs, before, how) {
  const { exists, cur } = read(claudeDir);
  if (!exists) return null;
  const { out } = without(slash(path.resolve(claudeDir)), cur, theirs, before, how);
  return theirs.settings === null && isEmpty(out) ? null : isDeepStrictEqual(out, theirs.settings) ? theirs.settings : out;
}

// The same for an install that has no theirs.json yet, from its backups, oldest first: [{ file, before, … }].
export function theirsFromBackups(claudeDir, backups, how) {
  const theirs = {};
  for (const { file, before, ...more } of backups) {
    try {
      const cur = file && JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
      if (cur) checkShape(cur, why => { throw new Error(why); });
      theirs.settings = cur && without(slash(path.resolve(claudeDir)), cur, theirs, before, { ...how, ...more }).out;
    } catch {}
  }
  return theirs;
}

// Uninstall. original: the settings.json from before this setup, given back as it was when nothing else changed.
// recorded: everything this setup ever added here is in its record. older: `original` holds what a version without one added.
// Gives in `back` the settings that are the person's again, in `rules` how many permission rules go,
// in `had`, unless recorded, what is known of the settings from before this setup, and in `unsure` what it may have added.
export function removeSettings(claudeDir, theirs, before, how, original, { recorded, older }) {
  const source = read(claudeDir), { cur, exists } = source, dir = slash(path.resolve(claudeDir));
  const { out, keys, given: back, rules: dropped } = without(dir, cur, theirs, before, how);
  let text = isDeepStrictEqual(out, cur) ? source.raw : json(out);
  if (exists && theirs.settings === null && isEmpty(out)) text = null;
  else if (exists && fs.existsSync(original)) {
    const old = fs.readFileSync(original, 'utf8');
    try { if (isDeepStrictEqual(parse(old), out)) text = old; } catch {}
  }
  const settings = { ...change(source, text), keys, back, rules: dropped, unsure: [], lostTheme: how.ourTheme(cur.theme) && { was: cur.theme, now: out.theme }, oldLine: lostStatusLine(claudeDir, dir, cur, out) };
  if (recorded) return settings;
  let had = {};
  try { if (!older) had = parse(fs.readFileSync(original, 'utf8')); } catch {}
  const unsure = [...ours(true), ...retired.settings].filter(([at, value]) => {
    const now = get(out, at);
    return now !== undefined && (value === undefined || now === value) && !isDeepStrictEqual(now, get(had, at));
  }).map(([at]) => at.join('.'));
  const runsIn = ({ hooks }, is) => Object.values(hooks ?? {}).flat().some(m => m.hooks.some(is));
  unsure.push(...ourHooks(dir, true).filter(({ is }) => runsIn(out, is) && !runsIn(had, is)).map(({ name }) => `hooks.${name}`));
  const known = { ...permissions, allow: setup.retired.allow };
  const rules = LISTS.flatMap(list => (get(out, ['permissions', list]) ?? []).filter(r => known[list]?.includes(r) && !get(had, ['permissions', list])?.includes(r)).map(r => ruleKey(list, r)));
  return { ...settings, had, unsure: [...unsure, ...rules] };
}
const parse = text => JSON.parse(text.replace(/^\uFEFF/, ''));

// Versions without a record, which did not write down whose hook it was, saved settings.json at each install: next to it, or in
// these folders. Says whether one of these copies has the rtk hook but not the status line of this setup: it was there before.
export function hadRtk(claudeDir, folders) {
  const dir = slash(path.resolve(claudeDir)), files = [...oldCopies(claudeDir).map(f => `${claudeDir}/${f}`), ...folders.map(f => `${f}/settings.json`)];
  return files.some(f => {
    try { const { hooks, statusLine } = parse(fs.readFileSync(f, 'utf8')); return !runsLine(dir, statusLine?.command) && flat(hooks).some(({ h }) => h.command === retired.rtk(dir).hook.command); } catch { return false; }
  });
}
const oldCopies = dir => { try { return fs.readdirSync(dir).filter(f => f.startsWith(`settings.json.bak-${OLD_ID}-`)).sort(); } catch { return []; } };

// Versions that replaced the person's status line only kept a copy of settings.json next to it, one more at each install. Gives
// the oldest one that still has their line, when nothing takes the place of ours.
function lostStatusLine(claudeDir, dir, cur, out) {
  if (!cur.statusLine || out.statusLine) return;
  return oldCopies(claudeDir).find(f => {
    try { const line = parse(fs.readFileSync(path.join(claudeDir, f), 'utf8')).statusLine?.command; return line && !runsLine(dir, line); } catch { return false; }
  });
}

// Restore. from: the settings.json to go back to, null for no file, undefined to leave it as it is. Plugins stay as they are.
export function restoreSettings(claudeDir, from) {
  const source = read(claudeDir), { cur, raw } = source;
  if (from === undefined) return { ...change(source, raw), keys: [] };
  const old = from && fs.readFileSync(from, 'utf8');
  let was = {};
  // The parser's own message quotes the file.
  try { if (old) was = JSON.parse(old.replace(/^\uFEFF/, '')); } catch { throw new Error(`${from} is not valid JSON`); }
  const out = { ...was };
  for (const k of ['enabledPlugins', 'extraKnownMarketplaces']) {
    if (cur[k] === undefined) delete out[k];
    else if (k in was || !isEmpty(cur[k])) out[k] = cur[k];
  }
  return { ...change(source, isDeepStrictEqual(out, was) ? old : json(out)), keys: Object.keys({ ...cur, ...out }).filter(k => !isDeepStrictEqual(cur[k], out[k])) };
}

// What Claude Code says of the plugins and marketplaces of this account.
export function claudePlugins(claudeDir) {
  const { exists, cur: { enabledPlugins, extraKnownMarketplaces } } = read(claudeDir);
  const load = f => { try { return JSON.parse(fs.readFileSync(path.join(claudeDir, 'plugins', f), 'utf8')) ?? {}; } catch { return {}; } };
  const installed = load(INSTALLED).plugins ?? {}, onDisk = load('known_marketplaces.json'), known = { ...extraKnownMarketplaces, ...onDisk };
  const user = p => [installed[p] ?? []].flat().find(isUser);
  return {
    exists,
    // undefined when settings.json does not name it: never installed, or uninstalled.
    enabled: p => (Object.hasOwn(enabledPlugins ?? {}, p) ? !!enabledPlugins[p] : undefined),
    installed: p => !!user(p),
    commit: p => user(p)?.gitCommitSha,
    knows: marketplace => Object.hasOwn(known, marketplace),
    // Where it comes from, for settings.json and for the copy on this machine.
    source: marketplace => ({ declared: extraKnownMarketplaces?.[marketplace]?.source, onDisk: onDisk[marketplace]?.source, folder: onDisk[marketplace]?.installLocation }),
    // Whether something else than these plugins, or than this account, needs the marketplace.
    needs: (marketplace, leaving) => Object.keys({ ...installed, ...enabledPlugins }).some(p => p.endsWith(`@${marketplace}`) &&
      !(leaving.includes(p) && [installed[p] ?? []].flat().every(isUser))),
  };
}
const INSTALLED = 'installed_plugins.json', isUser = i => (i?.scope ?? 'user') === 'user';

// The plugins and marketplaces to uninstall: only names this setup knows, that it added and that are still there. others and
// otherMarketplaces: those it knows and did not add, as far as the record says.
export function pluginsToRemove({ installed, knows, needs }, { plugins: before, marketplaces: added }) {
  const here = [...setup.plugins, 'session-bar@herdr-setup', ...retired.plugins].filter(installed), todo = here.filter(p => before.get(p)?.added);
  // It came with ours when its marketplace did.
  if (installed(COMPANION) && (before.get(COMPANION)?.added || (before.get('plannotator@plannotator')?.added && added.includes('plannotator')))) todo.push(COMPANION);
  const known = [...Object.keys(setup.marketplaces), 'herdr-setup', ...retired.marketplaces].filter(knows), ours = known.filter(m => added.includes(m));
  return { plugins: todo, others: here.filter(p => !todo.includes(p)), otherMarketplaces: known.filter(m => !added.includes(m)), marketplaces: ours.filter(m => !needs(m, todo)), needed: ours.filter(m => needs(m, todo)) };
}

// What plannotator's own installer added on this machine: not the skills in `ours`, files that this setup put there. Versions before
// the backups ran it.
export function plannotatorFiles(claudeDir, { installed }, ours) {
  let skills = [];
  try { skills = fs.readdirSync(path.join(claudeDir, 'skills')); } catch {}
  return [...skills.filter(s => (/^plannotator/.test(s) && !ours.some(f => f.startsWith(`skills/${s}/`))) || (s === 'diagram' && fs.existsSync(path.join(claudeDir, 'skills/diagram/.plannotator-installed')))).map(s => `skills/${s}`),
    ...[COMPANION].filter(installed), ...(fs.existsSync(`${home}/.local/bin/plannotator`) ? ['~/.local/bin/plannotator'] : [])];
}

// Where a marketplace with a pin stands: 'new', 'pinned', 'old' when this setup has to bring it to its commit, or 'theirs'. Without
// a commit it follows its source, and only this setup's own is brought to one. older: no record says whose it is.
function standing(name, source, { marketplaces: added, pins }, older) {
  const { repo, commit } = split(marketplaces[name]), { declared, onDisk } = source(name), now = declared ?? onDisk, last = pins.get(name);
  if (!now) return 'new';
  if (now.source !== 'github' || String(now.repo).toLowerCase() !== repo.toLowerCase() || Object.keys(now).some(k => !['source', 'repo', 'ref'].includes(k))) return 'theirs';
  if (now.ref === commit) return onDisk?.ref === commit ? 'pinned' : 'old';
  return (now.ref === undefined ? !last && (older || added.includes(name)) : now.ref === last) ? 'old' : 'theirs';
}

// What to do about the plugins. was: from claudePlugins. manifest: the record. older: see `standing`. takesPins(): whether this
// Claude Code can add a marketplace at a commit, asked only when that is needed.
// todo: the plugins to install, neither those the person turned off nor those they uninstalled since this setup offered them.
// sources: the marketplaces to add for them, and in `moves` those to bring to their commit. updates: the installed plugins that are
// at another commit. waiting: those that need a newer Claude Code.
export function planPlugins(was, manifest, older, takesPins) {
  const { exists, enabled, installed, knows, source, commit } = was, before = exists ? manifest.plugins : new Map();
  const record = new Map(before), pins = new Map(manifest.pins), gone = [];
  let todo = [], updates = [], waiting = [];
  for (const p of plugins) {
    const on = enabled(p), last = before.get(p);
    if (on === undefined ? !last : on && !installed(p)) todo.push(p);
    if (on === undefined && last?.added) gone.push(p);
    if (on !== undefined || last) record.set(p, on === undefined ? {} : last ?? {});
  }
  // Uninstalled, one that this setup no longer brings can only come back from the person.
  const old = retired.plugins.filter(p => before.get(p)?.added), stay = old.filter(installed);
  for (const p of old) if (enabled(p) === undefined && !installed(p)) record.delete(p);
  // Those whose marketplace this setup no longer has, when no earlier version brought it to a commit.
  const follows = stay.filter(p => { const from = marketplaceOf(p), { declared, onDisk } = source(from), now = declared ?? onDisk; return now && !marketplaces[from] && !isCommit(now.ref); });
  const stands = Object.fromEntries(Object.keys(marketplaces).filter(pinOf).map(name => [name, standing(name, source, manifest, older)])), at = p => stands[marketplaceOf(p)];
  for (const [name, stand] of Object.entries(stands)) if (stand === 'pinned' && (older || manifest.marketplaces.includes(name))) pins.set(name, pinOf(name));
  // From a marketplace of the person, only what they turned on themselves.
  const held = todo.filter(p => at(p) === 'theirs' && !enabled(p)), theirs = Object.keys(stands).filter(name => stands[name] === 'theirs');
  todo = todo.filter(p => !held.includes(p));
  let moves = Object.keys(stands).filter(name => stands[name] === 'old');
  updates = [...plugins, ...retired.plugins, COMPANION].filter(p => ['old', 'pinned'].includes(at(p)) && installed(p) && commit(p) !== pinOf(marketplaceOf(p)) && !todo.includes(p));
  const pinned = p => at(p) && at(p) !== 'theirs';
  if ((moves.length || updates.length || todo.some(pinned)) && !takesPins()) {
    waiting = [...todo.filter(pinned), ...updates];
    todo = todo.filter(p => !pinned(p));
    moves = updates = [];
  }
  const from = list => Object.entries(marketplaces).filter(([name]) => list.some(p => marketplaceOf(p) === name));
  const sources = Object.fromEntries([...from(todo), ...Object.entries(marketplaces).filter(([name]) => moves.includes(name))]);
  for (const name of theirs.filter(name => sources[name])) {
    // Their own source, when only settings.json has it.
    const { declared, onDisk } = source(name);
    if (!onDisk && declared.source === 'github' && isRepo(declared.repo)) sources[name] = declared.repo + (declared.ref ? `#${declared.ref}` : '');
    else delete sources[name];
  }
  const first = from(gone).filter(([name]) => !knows(name)).map(([, source]) => `claude plugin marketplace add ${source}, then `);
  return {
    record, pins, todo, sources, moves, updates, waiting, theirs,
    said: [
      stay.length && `note: this setup no longer brings these plugins, and leaves those you have: ${stay.join(', ')}${follows.length
        ? `. No longer reviewed here, these follow their source: ${follows.join(', ')}` : ''}. To remove one, run claude plugin uninstall <name>`,
      gone.length && `note: not installed again, since you uninstalled them: ${gone.join(', ')}. To get one back, run ${first.join('')}claude plugin install <name>`,
      theirs.length && `kept: your own marketplaces, not at a commit this setup reviewed: ${theirs.join(', ')}${held.length
        ? `. So these plugins of this setup are not installed: ${held.join(', ')}. To install one, run claude plugin install <name>` : ''}`,
    ].filter(Boolean),
  };
}

// Where these plugins come from, to show before they are installed: [{ from, commit, isTheirs, plugins }], with names without their
// marketplace. No commit: the source is followed as it changes. theirs: the marketplaces of the person.
export const pluginSources = (list, theirs) => Object.entries(marketplaces).map(([name, source]) => {
  const { repo, commit } = split(source), isTheirs = theirs.includes(name);
  return { from: isRepo(repo) && !isTheirs ? repo : name, commit, isTheirs, plugins: list.filter(p => marketplaceOf(p) === name).map(p => p.slice(0, p.lastIndexOf('@'))) };
}).filter(s => s.plugins.length);

// Claude Code refuses another commit for a marketplace that settings.json names: takes it out of there. Gives what puts back the
// entry, or the rest of it when it was added again.
export function releaseMarketplace(claudeDir, name) {
  const before = read(claudeDir), { [name]: entry, ...others } = before.cur.extraKnownMarketplaces ?? {};
  if (!entry) return () => {};
  change(before, json({ ...before.cur, extraKnownMarketplaces: others })).write();
  return () => {
    const now = read(claudeDir), all = now.cur.extraKnownMarketplaces;
    const out = { ...now.cur, extraKnownMarketplaces: { ...all, [name]: { ...entry, ...all?.[name] } } };
    if (!isDeepStrictEqual(out, now.cur)) change(now, isDeepStrictEqual(out, before.cur) ? before.raw : json(out)).write();
  };
}
// Takes a plugin out of the record of Claude Code, which then installs it anew: its options stay, unlike with an uninstall. Gives
// what puts the record back when nothing took its place, and turns the plugin off again if it was. Does nothing to an unknown format.
export function forgetPlugin(claudeDir, plugin) {
  const file = path.join(claudeDir, 'plugins', INSTALLED), real = fs.realpathSync(file), load = () => JSON.parse(fs.readFileSync(real, 'utf8'));
  const stop = why => { throw new Action(`fix ${slash(file)}: ${why}, then run ./install.sh again`); };
  const save = (all, entries) => change({ claudeDir, file, real, exists: true, stop }, json({ ...all, plugins: { ...all.plugins, [plugin]: entries.length ? entries : undefined } })).write();
  const all = load(), was = all.plugins[plugin], on = read(claudeDir).cur.enabledPlugins?.[plugin];
  if (all.version !== 2 || !Array.isArray(was)) return;
  save(all, was.filter(i => !isUser(i)));
  return () => {
    const now = load(), settings = read(claudeDir), { enabledPlugins } = settings.cur;
    if (!now.plugins[plugin]?.some(isUser)) save(now, was);
    if (!on && enabledPlugins?.[plugin]) change(settings, json({ ...settings.cur, enabledPlugins: { ...enabledPlugins, [plugin]: on } })).write();
  };
}
