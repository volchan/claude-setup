// What this setup changes in the machine's Claude Code settings.json, resolving every machine-specific path (OS, home,
// node) at install time so the repo itself holds none. Used by install.mjs; the only file that edits settings.json.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Something only the person can fix: exit code 2, and its message is the "ACTION:" line.
export class Action extends Error {}

const setup = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'settings.json'), 'utf8'));
const win = process.platform === 'win32';
export const slash = p => p.replace(/\\/g, '/');
const home = slash(os.homedir());
const onPath = cmd => spawnSync('sh', ['-c', `p=$(command -v ${cmd}) && ${win ? 'cygpath -m "$p"' : 'echo "$p"'}`], { encoding: 'utf8' }).stdout?.trim() || null;
export const has = cmd => !!onPath(cmd);

// Optional pieces that only exist on some machines (herdr desktop app, herdr-setup clone).
export const herdr = home + '/.config/herdr-app';
export const hasHerdr = fs.existsSync(herdr);
const openUrl = fs.existsSync(herdr + '/bin/herdr-open-url') ? herdr + '/bin/herdr-open-url' : slash(onPath('herdr-open-url') ?? herdr + '/bin/herdr-open-url');
const herdrPlugins = home + '/herdr-setup/claude-plugins';
const marketplaces = { ...setup.marketplaces, ...(fs.existsSync(herdrPlugins) ? { 'herdr-setup': herdrPlugins } : {}) };
export const plugins = [...setup.plugins, ...(fs.existsSync(herdrPlugins) ? ['session-bar@herdr-setup'] : [])];

function read(claudeDir) {
  const file = path.join(claudeDir, 'settings.json');
  const stop = why => { throw new Action(`fix ${slash(file)}: ${why}, then run ./install.sh again`); };
  const exists = !!fs.lstatSync(file, { throwIfNoEntry: false });
  // A link to a dotfiles folder stays a link: its target is what gets written.
  let real = file, cur = {};
  if (exists) {
    let text;
    try { real = fs.realpathSync(file); text = fs.readFileSync(real, 'utf8').replace(/^\uFEFF/, ''); } catch (e) { stop(`it cannot be read (${e.code})`); }
    if (!text.trim()) stop('it is empty, put {} in it or delete it');
    // The parser's own message quotes the file, which may hold tokens: only the place is shown.
    try { cur = JSON.parse(text); } catch (e) { stop(`invalid JSON at ${place(text, e.message)} (comments and trailing commas are not allowed)`); }
    checkShape(cur, stop);
  }
  return { file, real, exists, cur, stop };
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

function isObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

function checkShape(cur, stop) {
  const object = (v, where) => isObject(v) || stop(`${where} must be an object {…}`);
  const array = (v, where) => Array.isArray(v) || stop(`${where} must be a list […]`);
  object(cur, 'the whole file');
  for (const k of ['env', 'permissions', 'hooks', 'enabledPlugins', 'statusLine', 'modelSettings']) if (cur[k] != null) object(cur[k], k);
  for (const [model, v] of Object.entries(cur.modelSettings ?? {})) if (v != null) object(v, `modelSettings.${model}`);
  if (cur.permissions?.allow != null) array(cur.permissions.allow, 'permissions.allow');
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
    tools: Object.fromEntries(['git', 'claude', 'rtk', 'plannotator', 'jq'].map(t => [t, t === 'claude' ? !!claude : has(t)])),
    herdr_app: hasHerdr,
    herdr_setup_clone: fs.existsSync(herdrPlugins),
    statusline: (cur.statusLine?.command || '').includes('/statusline/statusline.sh'),
    statusline_lang: lang,
    rtk_hook: hooks.includes('rtk hook claude'),
    design_gate_hook: hooks.includes('herdr-design-gate.sh'),
    plugins_enabled: plugins.filter(p => cur.enabledPlugins?.[p]).length + '/' + plugins.length,
    missing_plugins: plugins.filter(p => !cur.enabledPlugins?.[p]),
  };
}

const GATE = 'hooks/herdr-design-gate.sh';
// Whether a command only runs this script of this setup: the one of this Claude dir, or of another one that moved or was
// copied here. A script of the person with the same name is still there, without this setup next to it.
function runs(dir, command, script) {
  const p = expand(dir, command).replace(/^(ba)?sh /, '');
  if (p === `${dir}/${script}`) return true;
  if (!p.endsWith(`/${script}`) || !/^(\/|[a-z]:\/)[^$`]*$/i.test(p) || !/^((ba)?sh )?("[^"]*"|'[^']*'|[^\s"';&|<>()])+$/.test(command)) return false;
  if (fs.existsSync(p)) return fs.existsSync(p.slice(0, -script.length) + 'statusline/e-cadre.mjs');
  // Gone: only the gate has a name of its own. A status line must be written the way this setup does.
  return script === GATE || /^bash "/.test(command);
}
const expand = (dir, command) => slash(String(command ?? '')).replace(/\$(CLAUDE_CONFIG_DIR|\{CLAUDE_CONFIG_DIR(:-[^}]*)?\})/g, () => dir)
  .replace(/\$\{?HOME\}?|~(?=\/)/g, () => home).replace(/["']/g, '');

// What this setup sets on this machine: [path in settings.json, value].
const leaves = (o, at = []) => Object.entries(o).flatMap(([k, v]) => (isObject(v) ? leaves(v, [...at, k]) : [[[...at, k], v]]));
const { permissions, ...values } = setup.settings;
const ours = () => leaves({ ...values, env: { ...values.env, ...(fs.existsSync(openUrl) ? { PLANNOTATOR_BROWSER: win ? openUrl + '.vbs' : openUrl } : {}) } });
// Its hooks. `is` recognises one that does the same job, however it is written.
const ourHooks = dir => [
  has('rtk') && { name: 'rtk', event: 'PreToolUse', matcher: 'Bash', hook: { type: 'command', command: 'rtk hook claude' },
    is: h => /^([^;&|]*\/)?rtk(\.exe)? hook claude$/.test(expand(dir, h.command)) },
  hasHerdr && { name: 'herdr-design-gate', event: 'PreToolUse', matcher: 'Agent', hook: { type: 'command', command: `sh "${dir}/${GATE}"` },
    is: h => runs(dir, h.command, GATE) },
  fs.existsSync(openUrl) && { name: 'herdr-open-url', event: 'PostToolUse', matcher: 'Artifact|mcp__.*artifacts.*__(publish_version|publish_files|edit_version|create_from_type)',
    hook: { type: 'command', command: `${win ? `"${slash(process.execPath)}" ` : ''}"${openUrl}" --hook`, timeout: 5 },
    is: h => /^([^;&|]*[/ ])?herdr-open-url --hook$/.test(expand(dir, h.command)) },
].filter(Boolean);

// The names --take knows here. A name also stands for everything under it, such as `env`.
export const settingKeys = () => [...ours().map(([at]) => at.join('.')), 'statusLine', ...ourHooks('').map(h => `hooks.${h.name}`)];
export const covers = (name, key) => name === 'all' || key === name || key.startsWith(`${name}.`);

// What the person set wins, except for the keys in `take`. Nothing is written before `backup` and `write`.
// before: the settings of the manifest. ourScript: statusline/statusline.sh is this setup's, or will be.
// first: no version that keeps a record or an original backup ran here.
export function plan(claudeDir, { ourScript, take, before, first }) {
  const { file, real, exists, cur, stop } = read(claudeDir);
  // Without the file, it starts again: that is not a choice about each setting.
  if (!exists) before = new Map();
  const dir = slash(path.resolve(claudeDir));
  const said = [], added = [], updated = [], kept = [], out = structuredClone(cur), record = new Map(before);
  const taken = key => take.some(name => covers(name, key));

  // One thing this setup sets. mine: what the person has, undefined for nothing. isOurs: it can be updated.
  // The record says that it was offered, and what this setup wrote as long as it is still there: never a value of the person.
  const settle = (key, mine, value, put, { isOurs, shown = key, quiet } = {}) => {
    const last = before.get(key), wrote = mine != null && last?.wrote === mine;
    record.set(key, wrote ? last : {});
    if (mine === value) return;
    if (taken(key) || (mine === undefined ? !last : isOurs ?? wrote)) {
      put(value);
      record.set(key, { wrote: value });
      (mine === undefined ? added : updated).push(shown);
    } else if (mine !== undefined && !quiet && (!last || last.wrote !== undefined)) kept.push(key);
  };

  const hidden = new Set();
  // This variable beats the setting, which would only be noise.
  if ('CLAUDE_CODE_AUTO_COMPACT_WINDOW' in (cur.env ?? {})) hidden.add('autoCompactWindow');
  // This one is the person's choice of model, and the setting would hide it.
  if ('ANTHROPIC_DEFAULT_MODEL' in { ...process.env, ...cur.env }) hidden.add('model');
  // Older Claude Code versions saved these two choices in .claude.json, where any value in settings.json hides them.
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(path.join(process.env.CLAUDE_CONFIG_DIR ? claudeDir : home, '.claude.json'), 'utf8')); } catch {}
  for (const k of ['theme', 'agentPushNotifEnabled']) if (saved?.[k] != null) hidden.add(k);

  for (const [at, value] of ours()) {
    const key = at.join('.');
    if (hidden.has(key) && !taken(key)) continue;
    // Something else than an object on the way there, such as "env": null, is a value of theirs too.
    const mine = at.reduce((o, k) => (o === undefined ? o : isObject(o) ? o[k] : null), cur);
    settle(key, mine, value, () => {
      let o = out;
      for (const k of at.slice(0, -1)) o = isObject(o[k]) ? o[k] : (o[k] = {});
      o[at[at.length - 1]] = value;
    }, { shown: `${key}=${value}` });
  }

  const had = cur.permissions?.allow ?? [];
  // Every version that added these rules also left one of these two. Without them, or later on, such a rule is the person's.
  const older = first && (fs.existsSync(`${dir}/statusline/e-cadre.mjs`) || Object.values(cur.hooks ?? {}).flat().some(m => m.hooks.some(h => runs(dir, h.command, GATE))));
  const retired = older ? had.filter(r => setup.retired.allow.includes(r)) : [];
  const allow = [...had.filter(r => !retired.includes(r)), ...permissions.allow.filter(r => ![had, cur.permissions?.deny, cur.permissions?.ask].flat().includes(r))];
  if (cur.permissions?.allow || allow.length) out.permissions = { ...cur.permissions, allow };
  if (retired.length) said.push(`removed the permission rules an earlier version of this setup added: ${retired.join(', ')}`);

  if (ourScript) {
    const line = cur.statusLine === undefined ? undefined : cur.statusLine?.command ?? null;
    settle('statusLine', line, `bash "${dir}/statusline/statusline.sh"`, command => { out.statusLine = { ...cur.statusLine, type: 'command', command }; },
      { isOurs: runs(dir, line, 'statusline/statusline.sh') });
  } else if (taken('statusLine')) {
    said.push('note: your own statusline/statusline.sh is kept, so statusLine is not changed. ./install.sh --replace takes both, with every file and setting of this setup');
  }

  const H = structuredClone(cur.hooks ?? {});
  // Says whether something went.
  const drop = unwanted => {
    const all = JSON.stringify(H);
    for (const [ev, list] of Object.entries(H)) {
      const left = list.map(m => ({ ...m, hooks: m.hooks.filter(h => !unwanted(h, m, ev)) }));
      if (JSON.stringify(left) === JSON.stringify(list)) continue;
      H[ev] = left.filter((m, i) => m.hooks.length || !list[i].hooks.length);
      if (!H[ev].length) delete H[ev];
    }
    return JSON.stringify(H) !== all;
  };
  // caveman's plugin brings its own hooks: the copies its older installer put in this Claude dir made them run twice.
  const cavemanCopy = h => /^(?:[^;&|]*\/)?node(?:\.exe)? (.*)$/.exec(expand(dir, h.command))?.[1].replace(/caveman-(activate|mode-tracker)\.js$/, '') === `${dir}/hooks/`;
  if (cur.enabledPlugins?.['caveman@caveman']) drop(cavemanCopy);
  // Not the person's choice: with herdr, it comes back.
  if (!hasHerdr && drop(h => runs(dir, h.command, GATE))) record.delete('hooks.herdr-design-gate');
  for (const { name, event, matcher, hook, is } of ourHooks(dir)) {
    const isGate = name === 'herdr-design-gate', seen = new Set();
    // Older installs could leave several that only differ in how the command is written: the first one stays.
    drop((h, m, ev) => {
      if (!is(h)) return false;
      const job = isGate || JSON.stringify([ev, { ...m, hooks: 0 }, { ...h, command: 0 }]);
      return seen.has(job) || !seen.add(job);
    });
    const found = Object.values(H).flat().flatMap(m => m.hooks).find(is);
    settle(`hooks.${name}`, cur.hooks === null ? null : found?.command, hook.command, command => {
      if (found) found.command = command;
      else (H[event] ??= []).push({ matcher, hooks: [hook] });
    }, { isOurs: isGate && !!found || undefined, quiet: !!found });
  }

  if (Object.keys(H).length || isObject(cur.hooks)) out.hooks = H;

  if (added.length) said.push(`note: settings of this setup added where you had none: ${added.join(', ')}. To refuse one, change it or delete it in settings.json: it stays that way`);
  if (updated.length) said.push(`note: settings updated to the value of this setup: ${updated.join(', ')}`);
  if (kept.length) said.push(`kept: your own ${kept.join(', ')}. To take the value of this setup, run ./install.sh --take ${kept.join(',')}`);

  const changed = JSON.stringify(out) !== JSON.stringify(cur);
  if (changed && exists) {
    try {
      fs.accessSync(real, fs.constants.W_OK);
      fs.accessSync(path.dirname(real), fs.constants.W_OK);
    } catch { stop('it is read-only, make it and its folder writable'); }
  }

  if (changed) said.push(`settings merged into ${slash(file)}`);

  return {
    changed,
    exists,
    said,
    record,
    // The top level keys that `write` changes.
    keys: Object.keys({ ...cur, ...out }).filter(k => JSON.stringify(cur[k]) !== JSON.stringify(out[k])),
    enabled: plugin => !!cur.enabledPlugins?.[plugin],
    // Saves settings.json in this folder once per install: when `write` will change it, and always in the original backup.
    backup(folder, original) {
      const copy = path.join(folder, 'settings.json');
      if (!(changed || original) || !exists || fs.existsSync(copy)) return;
      fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
      fs.copyFileSync(real, copy);
    },
    write() {
      if (!changed) return;
      // It may hold tokens: the file keeps its rights, a new one is private.
      const rights = exists ? fs.statSync(real).mode & 0o777 : 0o600;
      const tmp = real + '.claude-setup-tmp';
      fs.rmSync(tmp, { force: true });
      try {
        fs.writeFileSync(tmp, JSON.stringify(out, null, 2) + '\n', { mode: rights, flag: 'wx' });
        fs.chmodSync(tmp, rights);
        fs.renameSync(tmp, real);
      } catch (e) {
        fs.rmSync(tmp, { force: true });
        throw e;
      }
    },
  };
}

// What Claude Code says of the plugins and marketplaces of this account.
export function claudePlugins(claudeDir) {
  const { exists, cur: { enabledPlugins, extraKnownMarketplaces } } = read(claudeDir);
  const load = f => { try { return JSON.parse(fs.readFileSync(path.join(claudeDir, 'plugins', f), 'utf8')) ?? {}; } catch { return {}; } };
  const installed = load('installed_plugins.json').plugins ?? {}, known = { ...extraKnownMarketplaces, ...load('known_marketplaces.json') };
  return {
    exists,
    // undefined when settings.json does not name it: never installed, or uninstalled.
    enabled: p => (Object.hasOwn(enabledPlugins ?? {}, p) ? !!enabledPlugins[p] : undefined),
    installed: p => [installed[p] ?? []].flat().some(i => (i?.scope ?? 'user') === 'user'),
    knows: marketplace => Object.hasOwn(known, marketplace),
  };
}

// The plugins to install: neither those the person turned off, nor those they uninstalled since this setup offered them.
// The first argument comes from claudePlugins. before: the plugins of the manifest.
export function planPlugins({ exists, enabled, installed, knows }, before) {
  if (!exists) before = new Map();
  const record = new Map(before), todo = [], gone = [];
  for (const p of plugins) {
    const on = enabled(p), last = before.get(p);
    if (on === undefined ? !last : on && !installed(p)) todo.push(p);
    if (on === undefined && last?.added) gone.push(p);
    if (on !== undefined || last) record.set(p, on === undefined ? {} : last ?? {});
  }
  const from = list => Object.entries(marketplaces).filter(([name]) => list.some(p => p.endsWith(`@${name}`)));
  const first = from(gone).filter(([name]) => !knows(name)).map(([, source]) => `claude plugin marketplace add ${source}, then `);
  return {
    record, todo,
    sources: Object.fromEntries(from(todo)),
    said: gone.length ? `note: not installed again, since you uninstalled them: ${gone.join(', ')}. To get one back, run ${first.join('')}claude plugin install <name>` : '',
  };
}
