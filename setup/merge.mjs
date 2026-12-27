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
export const marketplaces = { ...setup.marketplaces, ...(fs.existsSync(herdrPlugins) ? { 'herdr-setup': herdrPlugins } : {}) };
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

// What the person already set wins. Nothing is written before `backup` and `write`.
// ourScript: statusline/statusline.sh is this setup's, or will be. When it is the person's, statusLine stays as it is.
export function plan(claudeDir, ourScript) {
  const { file, real, exists, cur, stop } = read(claudeDir);
  const dir = slash(path.resolve(claudeDir));
  const { permissions, ...defaults } = setup.settings;
  const said = [], added = [];
  // This variable beats the setting, which would only be noise.
  if ('CLAUDE_CODE_AUTO_COMPACT_WINDOW' in (cur.env ?? {})) delete defaults.autoCompactWindow;
  // This one is the person's choice of model, and the setting would hide it.
  if ('ANTHROPIC_DEFAULT_MODEL' in { ...process.env, ...cur.env }) delete defaults.model;
  // Older Claude Code versions saved these two choices in .claude.json, where any value in settings.json hides them.
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(path.join(process.env.CLAUDE_CONFIG_DIR ? claudeDir : home, '.claude.json'), 'utf8')); } catch {}
  for (const k of ['theme', 'agentPushNotifEnabled']) if (saved?.[k] != null) delete defaults[k];

  const fill = (mine, ours, at = '') => {
    const res = { ...mine };
    for (const [k, v] of Object.entries(ours)) {
      if (isObject(v)) { if (!(k in res) || isObject(res[k])) res[k] = fill(res[k], v, `${at}${k}.`); }
      else if (!(k in res)) { res[k] = v; added.push(`${at}${k}=${v}`); }
    }
    return res;
  };
  const out = fill(cur, defaults);
  if (added.length) said.push(`note: settings of this setup added where you had none: ${added.join(', ')}. To refuse one, give it another value in settings.json`);

  const had = cur.permissions?.allow ?? [];
  const retired = had.filter(r => setup.retired.allow.includes(r));
  const allow = [...had.filter(r => !retired.includes(r)), ...permissions.allow.filter(r => !had.includes(r))];
  if (cur.permissions?.allow || allow.length) out.permissions = { ...cur.permissions, allow };
  if (retired.length) said.push(`removed the permission rules an earlier version of this setup added: ${retired.join(', ')}`);

  const expand = cmd => slash(String(cmd ?? '')).replace(/\$\{?CLAUDE_CONFIG_DIR\}?/g, () => dir).replace(/\$\{?HOME\}?|~(?=\/)/g, () => home).replace(/["']/g, '');
  const line = cur.statusLine?.command;
  // Ours: the script of this Claude dir run as is, or the line of an earlier install in another dir, moved or copied here.
  const elsewhere = /^bash "([^"]*\/statusline)\/statusline\.sh"$/.exec(line)?.[1];
  if (ourScript && (!('statusLine' in cur) || expand(line).replace(/^(ba)?sh /, '') === `${dir}/statusline/statusline.sh` ||
    (elsewhere && (!fs.existsSync(elsewhere + '/statusline.sh') || fs.existsSync(elsewhere + '/e-cadre.mjs'))))) {
    out.statusLine = { ...cur.statusLine, type: 'command', command: `bash "${dir}/statusline/statusline.sh"` };
  } else if (ourScript) {
    said.push('note: your own status line is kept. For the one of this setup, remove "statusLine" from settings.json and run ./install.sh again');
  }
  if (out.env && fs.existsSync(openUrl)) out.env.PLANNOTATOR_BROWSER ??= win ? openUrl + '.vbs' : openUrl;

  const H = structuredClone(cur.hooks ?? {});
  const drop = unwanted => {
    for (const ev of Object.keys(H)) {
      if (!H[ev].some(m => m.hooks.some(unwanted))) continue;
      H[ev] = H[ev].map(m => ({ ...m, hooks: m.hooks.filter(h => !unwanted(h)) })).filter(m => m.hooks.length);
      if (!H[ev].length) delete H[ev];
    }
  };
  // caveman's plugin brings its own hooks: the copies its older installer put in this Claude dir made them run twice.
  const cavemanCopy = h => /^(?:[^;&|]*\/)?node(?:\.exe)? (.*)$/.exec(expand(h.command))?.[1].replace(/caveman-(activate|mode-tracker)\.js$/, '') === `${dir}/hooks/`;
  if (cur.enabledPlugins?.['caveman@caveman']) drop(cavemanCopy);
  const add = (ev, matcher, hook) => {
    const list = H[ev] = H[ev] || [];
    if (!list.some(m => m.hooks.some(h => h.command === hook.command))) list.push({ ...(matcher ? { matcher } : {}), hooks: [hook] });
  };
  if (has('rtk')) add('PreToolUse', 'Bash', { type: 'command', command: 'rtk hook claude' });
  // Ours however an older install or the person spelled it: one stays, and none without herdr.
  const isGate = h => expand(h.command).replace(/^(ba)?sh /, '') === `${dir}/hooks/herdr-design-gate.sh`;
  const gate = hasHerdr && Object.values(H).flat().flatMap(m => m.hooks).find(isGate);
  drop(h => isGate(h) && h !== gate);
  const gateCommand = `sh "${dir}/hooks/herdr-design-gate.sh"`;
  if (gate) gate.command = gateCommand;
  else if (hasHerdr) add('PreToolUse', 'Agent', { type: 'command', command: gateCommand });
  if (fs.existsSync(openUrl)) {
    const node = win ? `"${slash(process.execPath)}" ` : '';
    add('PostToolUse', 'Artifact|mcp__.*artifacts.*__(publish_version|publish_files|edit_version|create_from_type)', { type: 'command', command: `${node}"${openUrl}" --hook`, timeout: 5 });
  }

  if (Object.keys(H).length || isObject(cur.hooks)) out.hooks = H;

  const changed = JSON.stringify(out) !== JSON.stringify(cur);
  if (changed && exists) {
    try {
      fs.accessSync(real, fs.constants.W_OK);
      fs.accessSync(path.dirname(real), fs.constants.W_OK);
    } catch { stop('it is read-only, make it and its folder writable'); }
  }

  said.push(changed ? `settings merged into ${slash(file)}` : `settings already up to date in ${slash(file)}`);

  return {
    changed,
    exists,
    said,
    // The top level keys that `write` changes.
    keys: Object.keys({ ...cur, ...out }).filter(k => JSON.stringify(cur[k]) !== JSON.stringify(out[k])),
    enabled: plugin => !!cur.enabledPlugins?.[plugin],
    // Saves settings.json in this folder when `write` will change it, once per install.
    backup(folder) {
      const copy = path.join(folder, 'settings.json');
      if (!changed || !exists || fs.existsSync(copy)) return;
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
