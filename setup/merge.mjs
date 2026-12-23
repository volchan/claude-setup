// Merges the portable setup into the machine's Claude Code settings.json, resolving every
// machine-specific path (OS, home, node) at install time so the repo itself holds none.
// Usage: node merge.mjs <claude-dir> merge|doctor|plugins|options
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const [claudeDir, mode = 'merge'] = process.argv.slice(2);
if (!claudeDir) { console.error('usage: node merge.mjs <claude-dir> merge|doctor|plugins|options'); process.exit(1); }
const setup = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'settings.json'), 'utf8'));
const win = process.platform === 'win32';
const slash = p => p.replace(/\\/g, '/');
const home = slash(os.homedir()), dir = slash(path.resolve(claudeDir));
const onPath = cmd => spawnSync(win ? 'where' : 'sh', win ? [cmd] : ['-c', `command -v ${cmd}`], { encoding: 'utf8' }).stdout?.split(/\r?\n/)[0].trim() || null;
const has = cmd => !!onPath(cmd);

// Optional pieces that only exist on some machines (herdr desktop app, herdr-setup clone).
const herdr = home + '/.config/herdr-app';
const openUrl = fs.existsSync(herdr + '/bin/herdr-open-url') ? herdr + '/bin/herdr-open-url' : slash(onPath('herdr-open-url') ?? herdr + '/bin/herdr-open-url');
const herdrPlugins = home + '/herdr-setup/claude-plugins';
const marketplaces = { ...setup.marketplaces, ...(fs.existsSync(herdrPlugins) ? { 'herdr-setup': herdrPlugins } : {}) };
const plugins = [...setup.plugins, ...(fs.existsSync(herdrPlugins) ? ['session-bar@herdr-setup'] : [])];

if (mode === 'plugins') {
  for (const [name, src] of Object.entries(marketplaces)) console.log(`marketplace\t${name}\t${src}`);
  for (const p of plugins) console.log(`plugin\t${p}`);
  process.exit(0);
}
if (mode === 'options') {
  for (const [p, o] of Object.entries(setup.pluginOptions || {})) console.log(`${p}\t${JSON.stringify(o)}`);
  process.exit(0);
}

const file = path.join(claudeDir, 'settings.json');
const cur = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};

if (mode === 'doctor') {
  const hooks = JSON.stringify(cur.hooks || {});
  console.log(JSON.stringify({
    os: process.platform,
    claude_dir: dir,
    tools: Object.fromEntries(['git', 'claude', 'rtk', 'plannotator', 'jq'].map(t => [t, has(t)])),
    herdr_app: fs.existsSync(herdr),
    herdr_setup_clone: fs.existsSync(herdrPlugins),
    statusline: (cur.statusLine?.command || '').includes('/statusline/statusline.sh'),
    statusline_lang: fs.existsSync(path.join(claudeDir, 'statusline', 'lang')) ? fs.readFileSync(path.join(claudeDir, 'statusline', 'lang'), 'utf8').trim() : null,
    rtk_hook: hooks.includes('rtk hook claude'),
    design_gate_hook: hooks.includes('herdr-design-gate.sh'),
    plugins_enabled: plugins.filter(p => cur.enabledPlugins?.[p]).length + '/' + plugins.length,
    missing_plugins: plugins.filter(p => !cur.enabledPlugins?.[p]),
  }, null, 2));
  process.exit(0);
}

// ── merge ──
const s = setup.settings;
const out = { ...cur, ...s, env: { ...(cur.env || {}), ...s.env } };
out.permissions = { ...(cur.permissions || {}), ...s.permissions, allow: [...new Set([...(cur.permissions?.allow || []), ...s.permissions.allow])] };
out.statusLine = { type: 'command', command: `bash "${dir}/statusline/statusline.sh"` };
if (fs.existsSync(openUrl)) out.env.PLANNOTATOR_BROWSER = win ? openUrl + '.vbs' : openUrl;

const H = out.hooks = structuredClone(cur.hooks || {});
// caveman's hooks come from its plugin; older hand-added copies made them run twice.
for (const ev of Object.keys(H)) {
  H[ev] = H[ev].map(m => ({ ...m, hooks: m.hooks.filter(h => !/caveman-(activate|mode-tracker)\.js/.test(h.command)) })).filter(m => m.hooks.length);
  if (!H[ev].length) delete H[ev];
}
const add = (ev, matcher, hook) => {
  const list = H[ev] = H[ev] || [];
  if (!list.some(m => m.hooks.some(h => h.command === hook.command))) list.push({ ...(matcher ? { matcher } : {}), hooks: [hook] });
};
if (has('rtk')) add('PreToolUse', 'Bash', { type: 'command', command: 'rtk hook claude' });
add('PreToolUse', 'Agent', { type: 'command', command: `sh "${dir}/hooks/herdr-design-gate.sh"` });
if (fs.existsSync(openUrl)) {
  const node = win ? `"${slash(process.execPath)}" ` : '';
  add('PostToolUse', 'Artifact|mcp__.*artifacts.*__(publish_version|publish_files|edit_version|create_from_type)', { type: 'command', command: `${node}"${openUrl}" --hook`, timeout: 5 });
}

fs.writeFileSync(file + '.tmp', JSON.stringify(out, null, 2) + '\n');
fs.renameSync(file + '.tmp', file);
console.log(`settings merged into ${slash(file)}`);
