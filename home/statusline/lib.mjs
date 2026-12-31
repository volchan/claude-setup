// Status line: data and drawing helpers. Node only (no pwsh spawn).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const DEFAULT_DIR = path.join(os.homedir(), '.claude');
// The true path: links followed, letter case of the disk.
const real = p => { try { return fs.realpathSync.native(p); } catch { return p; } };
// Claude Code can drop CLAUDE_CONFIG_DIR from the commands it runs: then the folder whose statusline/ was called (a link is not
// followed), if Claude Code keeps an account in it. Set for the parser in ./hud and the refresh, but never to the default folder,
// whatever path leads there: Claude Code would use another login.
function claudeDir() {
  if (process.env.CLAUDE_CONFIG_DIR) return process.env.CLAUDE_CONFIG_DIR;
  const from = process.argv[1] && path.dirname(path.dirname(process.argv[1]));
  if (!from || real(from) === real(DEFAULT_DIR) || !['.claude.json', 'settings.json'].every(f => fs.existsSync(path.join(from, f)))) return DEFAULT_DIR;
  return process.env.CLAUDE_CONFIG_DIR = from;
}
export const CLAUDE_DIR = claudeDir();

// ── Palettes: one colour for each role, by the name of the theme of Claude Code. The daltonized ones tell the levels apart without
// red against green. Claude Code turns them into the 256 colours of a terminal that has no more. The contrasts are in palette.test.mjs. ──
const DARK = {
  text: '#e7e9ef',
  muted: '#a9aebb',
  dim: '#868c9b',
  frame: '#404450',    // also the empty part of a gauge
  personal: '#fd79a8', // the default account
  info: '#74b9ff',     // another account, the plan mode, thinking, a cold cache
  accent: '#a29bfe',   // the model, the agents
  place: '#81ecec',    // the branch, the output style
  ok: '#00b894',       // the four levels, also for modes, badges and alerts
  warn: '#fdcb6e',
  high: '#fea172',
  alert: '#ff7675',
};
// okBar and the like: the filled dots of a gauge, brighter than a text. A palette without them uses the colour of the level.
const LIGHT = {
  text: '#191433', muted: '#3a3a3a', dim: '#595959', frame: '#787878', personal: '#a3197c', info: '#0a4cab', accent: '#6d19b2', place: '#00484c',
  ok: '#004c19', warn: '#4c4200', high: '#7f1900', alert: '#b20030',
  okBar: '#007f4c', warnBar: '#a87800', highBar: '#b24c00', alertBar: '#e00019',
};
export const PALETTES = {
  __proto__: null, dark: DARK, light: LIGHT,
  'dark-daltonized': { ...DARK, dim: '#8d93a3', frame: '#6a7486', personal: '#e3a6d8', info: '#9cc4ee', ok: '#3d9bff', warn: '#fff0a0', high: '#f7b90f', alert: '#ff6a3a' },
  'light-daltonized': {
    ...LIGHT, personal: '#6b1966', info: '#2b3f7f', ok: '#0a4cb2', high: '#3c1400', alert: '#a5007a',
    okBar: '#004cff', warnBar: '#b24c00', highBar: '#6b1900', alertBar: '#e5007f',
  },
};
// The palette in use.
export let T = PALETTES.dark;
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export const fg = (h, s) => s === '' ? '' : `\x1b[38;2;${rgb(h).join(';')}m${s}\x1b[39m`;
export const bold = s => s && `\x1b[1m${s.replace(/\x1b\[(1|22)m/g, '')}\x1b[22m`;
export const strip = s => s.replace(/\x1b\[[0-9;]*m|\x1b\]8;;[^\x1b]*\x1b\\/g, '');

// ── Cells a terminal gives to a text. ──
// shortcut: a table of ranges, not the whole of East Asian Width. Not covered: ambiguous-width signs (counted 1), wide signs
// of other blocks, and terminals that draw a joined emoji as its parts.
const ONE_CELL = /^[\x20-\x7e\xa0-\u02ff\u2010-\u2027\u20a0-\u20bf\u2190-\u22ff\u2500-\u25fc\u2713\u2717]*$/; // all our own signs: no segmenting
const EMOJI = /\p{Emoji_Presentation}|\p{Extended_Pictographic}\ufe0f|\ufe0f\u20e3/u; // one sign of 2 cells, joined parts included
const NO_CELL = /[\p{Mn}\p{Me}\p{Cf}\u1160-\u11ff\ud7b0-\ud7ff]/u; // accents, joiners, the vowels and finals of a decomposed Hangul syllable
const WIDE = /[\u1100-\u115f\u2329\u232a\u2e80-\u303e\u3041-\ua4cf\ua960-\ua97f\uac00-\ud7a3\uf900-\ufaff\ufe10-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{16fe0}-\u{1b2ff}\u{1f200}-\u{1f2ff}\u{20000}-\u{3fffd}]/u;
let segmenter;
const signs = s => (segmenter ??= new Intl.Segmenter()).segment(s);
const count = s => { let n = 0; for (const c of s) n += NO_CELL.test(c) ? 0 : WIDE.test(c) ? 2 : 1; return n; };
const cells = sign => EMOJI.test(sign) ? 2 : count(sign);
// Segmenting costs some ms: only for emoji, whose parts share their cells.
export const vlen = s => {
  const t = strip(s);
  if (ONE_CELL.test(t)) return t.length;
  return EMOJI.test(t) ? Array.from(signs(t)).reduce((n, x) => n + cells(x.segment), 0) : count(t);
};
// The address as URL writes it, all in ASCII. Another scheme or a broken address: the text alone.
export const link = (url, s) => {
  try { const { protocol, href } = new URL(url); if (['https:', 'file:'].includes(protocol)) return `\x1b]8;;${href}\x1b\\${s}\x1b]8;;\x1b\\`; } catch {}
  return s;
};
// Text on one row, without what has no shape of its own: control characters, halves of a pair, marks of direction, zero-width signs.
// Kept where writing needs them: joiners after an emoji or a letter that is not Latin, and the tags of a flag.
const SHAPELESS = /[\p{Cc}\p{Cs}\xad\u061c\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff]|(?<!\u{1f3f4}[\u{e0020}-\u{e007e}]{0,6})[\u{e0000}-\u{e007f}]/gu;
const plainText = s => strip(s).replace(/[\t-\r\x85\u2028\u2029]+/g, ' ').replace(SHAPELESS, '').replace(/(?<![^\0-\u024f\u200c\u200d])[\u200c\u200d]+/g, '');
// Every string in a value. Dates and numbers stay.
function plain(v) {
  if (typeof v === 'string') return plainText(v);
  if (Array.isArray(v)) return v.map(plain);
  return v && Object.getPrototypeOf(v) === Object.prototype ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)])) : v;
}
export const pad = (s, n) => s + ' '.repeat(Math.max(0, n - vlen(s)));
// The first signs of a text that fit in n cells: a sign is never cut in the middle.
function head(s, n) {
  if (ONE_CELL.test(s)) return s.slice(0, Math.max(0, n));
  let out = '';
  for (const { segment: g } of signs(s)) {
    if ((n -= cells(g)) < 0) break;
    out += g;
  }
  return out;
}
// A value that is not text is written as text: the transcript keeps what the model gave.
export const cut = (s, n) => vlen(s = String(s ?? '')) <= n ? s : head(s, n - 1) + '…';

// Cut at the end of a word when there is one.
export function short(s, n) {
  if (vlen(s) <= n) return s;
  if (n < 2) return '';
  const start = head(s, n), end = [...start.matchAll(/[-_/. ]/g)].map(m => m.index).filter(Boolean).at(-1);
  return end ? start.slice(0, end) + '…' : cut(s, n);
}

// Hard clip of an ANSI string to w visible cells (last resort).
export function clip(s, w) {
  if (vlen(s) <= w) return s;
  let out = '', left = w - 1, full = false;
  // Escape codes are at the odd places: all of them stay.
  s.split(/(\x1b\[[0-9;]*m|\x1b\]8;;[^\x1b]*\x1b\\)/).forEach((part, i) => {
    if (i % 2) out += part;
    else if (!full) {
      const kept = head(part, left);
      out += kept;
      left -= vlen(kept);
      full = kept !== part;
    }
  });
  return out + '…';
}
// First text (rich → poor) that fits.
export const firstFit = (w, texts) => texts.find(s => vlen(s) <= w) ?? clip(texts.at(-1), w);

// ── Value colours: green → yellow → orange → red ──
const level = p => p >= 85 ? 'alert' : p >= 70 ? 'high' : p >= 50 ? 'warn' : 'ok';
export const heat = p => T[level(p)];
const clampP = p => Math.min(100, Math.max(0, p || 0));
// Whole cells: 1 at least as soon as something is used, all of them only at 100%.
export function bar(p, n) {
  const on = !p ? 0 : p >= 100 ? n : Math.max(1, Math.min(n - 1, Math.round(p * n / 100)));
  return fg(T[`${level(p)}Bar`] ?? heat(p), '●'.repeat(on)) + fg(T.frame, '·'.repeat(n - on));
}

export const pct = p => bold(fg(heat(p), L.pct(Math.round(p))));

// ── Labels: `lang` next to this file holds `en` or `fr` (the installer asks); English when absent. ──
const LABELS = {
  en: { locale: 'en', credit: 'Paid credit', creditStopped: 'Credits stopped', thinking: 'thinking', fast: 'fast', dirs: 'dirs', around: 'full around', until: 'full until', available: 'available', update: 'update Volchan code',
    idle: 'nothing running', idleShort: 'idle', task: 'task', cache: 'cache', cold: 'cold cache', reread: 'to re-read', noCache: 'no cache yet', week: '7d', personal: 'Personal', pct: n => `${n}%`, days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] },
  fr: { locale: 'fr', credit: 'Crédit payant', creditStopped: 'Crédits arrêtés', thinking: 'pensée', fast: 'rapide', dirs: 'dossiers', around: 'plein vers', until: 'plein jusqu’à', available: 'dispo', update: 'maj Volchan code',
    idle: 'rien en cours', idleShort: 'au repos', task: 'tâche', cache: 'cache', cold: 'cache froid', reread: 'à relire', noCache: 'pas de cache', week: '7j', personal: 'Perso', pct: n => `${n} %`, days: ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'] },
};
const lang = (() => { try { return fs.readFileSync(new URL('./lang', import.meta.url), 'utf8').trim(); } catch { return 'en'; } })();
export const L = LABELS[lang] || LABELS.en;

// ── Formatting ──
export const fmtTok = n => n >= 1e6 ? `${(n / 1e6).toFixed(n % 1e6 ? 1 : 0)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n);
// Whole units, rounded down so that a limit never looks reached too early; the cents of an amount under 10. Plain spaces: one cell each.
const money = (amount, { currency, decimal_places }) => {
  const value = amount / 10 ** decimal_places, digits = value >= 10 || Number.isInteger(value) ? 0 : decimal_places;
  const format = new Intl.NumberFormat(L.locale, { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits });
  return format.format(digits ? value : Math.floor(value)).replace(/\s/g, ' ');
};
// The day too when it is not today, but for a time less than `near` seconds away.
export const clock = (epoch, now, near = 0) => {
  const t = new Date(epoch * 1000), hm = `${t.getHours()}:${String(t.getMinutes()).padStart(2, '0')}`;
  return epoch - now < near || t.toDateString() === new Date(now * 1000).toDateString() ? hm : `${L.days[t.getDay()]} ${hm}`;
};

// ── Data sources ──
// Same hardening as caveman-statusline.ps1: no symlink, ≤ 64 bytes, whitelist characters.
function readFlag(p) {
  try {
    const st = fs.lstatSync(p);
    if (st.isSymbolicLink() || st.size > 64) return null;
    const t = fs.readFileSync(p, 'utf8');
    return t.split(/\r?\n/)[0].trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
  } catch { return null; }
}
// Same names as caveman-statusline.sh 4.1.0: a level of an older version shows as the skill it became, any other value shows nothing.
const CAVE_BADGES = Object.fromEntries([
  [{ name: 'CAVEMAN', short: 'CAVE', mode: '' }, ['caveman', 'lite', 'full']],
  [{ name: 'ULTRACAVE', short: 'ULTRA', mode: '' }, ['ultracave', 'ultra']],
  [{ name: 'MEGACAVE', short: 'MEGA', mode: '' }, ['megacave', 'wenyan', 'wenyan-lite', 'wenyan-full', 'wenyan-ultra']],
  ...['commit', 'review', 'compress'].map(m => [{ name: 'CAVEMAN', short: 'CAVE', mode: ':' + m.toUpperCase() }, [m]]),
].flatMap(([badge, modes]) => modes.map(m => [m, badge])));
// The last folder of the path, without a leading dot and `claude-`: ~/.claude-work is Work. Latin letters only, one cell each.
export function accountName(dir, p = path) {
  const name = p.basename(p.resolve(dir)).normalize('NFC').replace(/\s+/g, ' ').replace(/[^\x20-\x7e\u00c0-\u024f]/g, '').trim().replace(/^\.*(claude([-_ ]+|$))?/i, '') || 'Claude';
  return cut(name[0].toUpperCase() + name.slice(1), 12);
}
// As Claude Code reads them: user, project, then local settings, the last one that has a value wins.
// shortcut: without managed settings and --settings, add them when someone sets a theme or a plugin there.
const settingsOf = proj => {
  const local = proj ? ['settings.json', 'settings.local.json'].map(f => path.join(proj, '.claude', f)) : [];
  return [path.join(CLAUDE_DIR, 'settings.json'), ...local].map(readJson);
};
// A disabled or removed plugin leaves its mode files behind.
function pluginEnabled(name, proj) {
  const set = Object.assign({}, ...settingsOf(proj).map(s => s?.enabledPlugins));
  return Object.entries(set).some(([id, on]) => on && id.startsWith(name + '@'));
}
// The token of each role in the themes of this setup, home/themes/. Those for the bars can be missing: then the bars have the text colour.
const TOKENS = {
  text: 'text', muted: 'inactiveShimmer', dim: 'inactive', frame: 'promptBorder', personal: 'briefLabelYou', info: 'planMode', accent: 'claude', place: 'ide',
  ok: 'success', warn: 'warning', high: 'autoAccept', alert: 'error',
  okBar: 'rainbow_green', warnBar: 'rainbow_yellow', highBar: 'rainbow_orange', alertBar: 'rainbow_red',
};
// The colours of a theme file, or nothing when one of them is not #rrggbb: they go to the terminal.
export function paletteOf(theme) {
  const all = Object.entries(TOKENS).map(([role, token]) => [role, theme?.overrides?.[token]]).filter(([role, hex]) => hex != null || !role.endsWith('Bar'));
  return all.every(([, hex]) => typeof hex === 'string' && /^#[0-9a-f]{6}$/i.test(hex)) ? Object.fromEntries(all) : undefined;
}
// The palette for the theme of Claude Code, the dark one in doubt. An older version kept the theme in .claude.json.
// `auto`: Claude Code asks the terminal and tells nobody. It starts from COLORFGBG ("text;background"), and so does this.
// A theme of this setup gives its colours. Another one gives its base only: nobody checked what its colours are like as text here.
// shortcut: the theme of a plugin (custom:<plugin>:<slug>) counts as dark, read its file when such light themes are in use.
function paletteFor(proj) {
  const isText = v => typeof v === 'string', old = () => readJson(path.join(process.env.CLAUDE_CONFIG_DIR || os.homedir(), '.claude.json'))?.theme;
  let theme = settingsOf(proj).map(s => s?.theme).filter(isText).at(-1) ?? old();
  if (theme === 'auto') theme = /;(7|15)$/.test(process.env.COLORFGBG) ? 'light' : 'dark';
  const [, slug] = isText(theme) && /^custom:([^:/\\]+)$/.exec(theme) || [];
  if (slug) {
    const file = readJson(path.join(CLAUDE_DIR, 'themes', `${slug}.json`)), own = slug.startsWith('volchan-') && paletteOf(file);
    if (own) return own;
    theme = file?.base;
  }
  return isText(theme) && PALETTES[theme.replace(/-ansi$/, '')] || PALETTES.dark;
}
function readBadges(input) {
  const out = [];
  // The mode of this session first, 'off' included: the shared file holds the last mode set in any session, and `claude -p` removes it.
  const sid = /^[\w-]{1,128}$/.test(input.session_id || '') ? input.session_id : null;
  const cm = (sid && readFlag(path.join(CLAUDE_DIR, '.caveman-sessions', sid + '.mode'))) ?? readFlag(path.join(CLAUDE_DIR, '.caveman-active'));
  if (Object.hasOwn(CAVE_BADGES, cm)) out.push({ ...CAVE_BADGES[cm], color: T.high });
  // As ponytail reads it: in a project, off is a missing file, and the shared one holds the last mode of any project.
  // Its project comes from the variable that hooks get too: after /cd, project_dir is the new folder and the variable is not.
  const proj = input.workspace?.project_dir, key = process.env.CLAUDE_PROJECT_DIR?.trim() || proj;
  const flag = key ? path.join('ponytail-modes', crypto.createHash('sha256').update(path.normalize(key)).digest('hex')) : '.ponytail-active';
  const pm = readFlag(path.join(CLAUDE_DIR, flag));
  if (pm && pm !== 'off' && pluginEnabled('ponytail', proj)) out.push({ name: 'PONYTAIL', short: 'PONY', mode: pm === 'full' ? '' : ':' + pm.toUpperCase(), color: T.ok });
  return out;
}

function readAccount() {
  const personal = path.relative(DEFAULT_DIR, CLAUDE_DIR) === '', account = personal ? L.personal : accountName(CLAUDE_DIR);
  // herdr session-bar mod reads <terminal>.account to label the tab; only write on change.
  const term = process.env.HC_TERMINAL_ID;
  if (term && /^[\w-]+$/.test(term)) {
    const f = path.join(os.homedir(), '.local', 'state', 'herdr-session-bar', term + '.account');
    try { if (fs.readFileSync(f, 'utf8') !== account) throw 0; } catch { try { fs.mkdirSync(path.dirname(f), { recursive: true }); writePrivate(f, account); } catch {} }
  }
  return { name: account, color: personal ? T.personal : T.info };
}

function readBranch(cwd) {
  try {
    // Started in node's folder, which always exists: -C names the project.
    const r = spawnSync('git', ['-C', path.resolve(cwd), 'symbolic-ref', '-q', 'HEAD'], { cwd: path.dirname(process.execPath), encoding: 'utf8', timeout: 300, windowsHide: true });
    // Detached: 1 and no message. macOS without its developer tools: 1 and a message.
    if (r.status === 1 && !r.stderr) return 'HEAD (no branch)';
    return r.status === 0 ? r.stdout.trim().replace(/^refs\/heads\//, '') : '';
  } catch { return ''; }
}

// Agents and tasks: claude-hud 0.1.0's own parser, vendored in ./hud (MIT) so every machine
// works whatever hud version is installed (0.15+ bundles it into one file with another API).
const readActivity = file => import(new URL('./hud/transcript.js', import.meta.url).href).then(m => m.parseTranscript(file)).catch(() => ({ agents: [], todos: [] }));
// The newer version of this setup to mention, or ''. Only read: the hook looks it up. By the path of the command, as for the refresh. hooks/ may lack it.
const newerSetup = () => import(pathToFileURL(path.join(path.dirname(process.argv[1]), '..', 'hooks', 'volchan-new-version.mjs')).href)
  .then(m => m.newerVersion(CLAUDE_DIR)?.latest ?? '').catch(() => '');

// Burn rate: linear projection of a quota window from "used % so far" vs "time elapsed in the window".
export function quota(q, windowSec, now) {
  if (!q || q.used_percentage == null) return null;
  const p = q.used_percentage, left = Math.max(0, (q.resets_at || 0) - now), elapsed = windowSec - left;
  const out = { pct: p, reset: q.resets_at, eta: null };
  // Limit clearly reached before the reset at the current pace (10 % margin: early-window noise).
  if (q.resets_at && elapsed > windowSec * 0.05 && p >= 1 && p < 100 && p * windowSec / elapsed >= 110) out.eta = (100 - p) * elapsed / p;
  return out;
}

// Claude Code gives the width of the terminal in COLUMNS and cuts a row that is not 4 columns narrower.
export function width() {
  return Math.max(40, process.stdout.columns || (parseInt(process.env.COLUMNS || 120, 10) || 0) - 4);
}

// Permission mode is not in the status line stdin; each user entry of the transcript records it, so read the latest from the tail.
// shortcut: a mode switched with no message since stays stale until the next prompt; drop this when stdin carries permission_mode.
function readMode(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size, len = Math.min(size, 256 * 1024), buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, size - len);
    const all = [...buf.toString('utf8').matchAll(/"permissionMode":"([A-Za-z]+)"/g)];
    return all.length ? all[all.length - 1][1] : '';
  } catch { return ''; } finally { if (fd !== undefined) fs.closeSync(fd); }
}

// used_percentage is relative to the auto-compact window, which the status line input does not carry:
// take it from its setting when set, else derive it from tokens ÷ percentage (integer %, and Claude Code counts tokens slightly differently: only from 20% on, rounded to 50k).
const parseTokens = v => { const m = String(v ?? '').trim().match(/^(\d+(?:\.\d+)?)\s*([kKmM]?)$/); return m ? Math.round(+m[1] * ({ k: 1e3, m: 1e6 }[m[2].toLowerCase()] || 1)) : null; };
export function contextLimit(used, pct, configured = parseTokens(process.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW) ?? parseTokens(readJson(path.join(CLAUDE_DIR, 'settings.json'))?.autoCompactWindow)) {
  if (configured) return configured;
  return used && pct >= 20 ? Math.round(used / (pct / 100) / 5e4) * 5e4 : null;
}

const words = s => `-${String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-')}-`;
// The credits, while a quota that this session uses is full: they pay for what goes on.
const creditInUse = (input, quotas, now) => quotas.some(q => q?.pct >= 100 && (q.reset == null || q.reset > now)) ? freshCredit(input, now) : null;

// From the path as received: the text next to a link can lose characters, its address cannot.
const folderUrl = dir => { try { return pathToFileURL(dir).href; } catch { return ''; } };

export async function collect(input, { now = Date.now() / 1000, w = width() } = {}) {
  const cw = input.context_window || {}, cu = cw.current_usage || {}, pc = input.prompt_cache;
  const cwd = input.workspace?.current_dir || input.cwd || process.cwd();
  const [tr, newer] = await Promise.all([readActivity(input.transcript_path), newerSetup()]);
  const used = (cu.input_tokens || 0) + (cu.cache_creation_input_tokens || 0) + (cu.cache_read_input_tokens || 0);
  const q5 = quota(input.rate_limits?.five_hour, 5 * 3600, now), q7 = quota(input.rate_limits?.seven_day, 7 * 86400, now);
  const models = (input.rate_limits?.model_scoped ?? []).map(m => ({ name: m.display_name, ...quota(m, 7 * 86400, now) }));
  const model = words(`${input.model?.id} ${input.model?.display_name}`), inUse = models.filter(m => model.includes(words(m.name)));
  // The one place that makes names, paths and texts plain: the parts below draw them as they are.
  return plain({
    now, w,
    model: input.model?.display_name || input.model?.id || '?',
    effort: typeof input.effort === 'string' ? input.effort : input.effort?.level || '',
    thinking: !!input.thinking?.enabled, fast: !!input.fast_mode,
    style: input.output_style?.name && input.output_style.name !== 'default' ? input.output_style.name : '',
    mode: input.permission_mode || readMode(input.transcript_path),
    agentName: input.agent?.name || '', newer,
    dirName: path.basename(cwd), dirUrl: folderUrl(cwd), added: input.workspace?.added_dirs?.length || 0, branch: readBranch(cwd),
    ctx: { pct: cw.used_percentage ?? 0, used, limit: contextLimit(used, cw.used_percentage) },
    // One place for the quota of a model: the one in use, else the fullest.
    q5, q7, qm: inUse[0] ?? models.sort((a, b) => b.pct - a.pct)[0] ?? null, credit: creditInUse(input, [q5, q7, ...inUse], now),
    // null: a Claude Code that does not tell.
    cache: pc?.caching_observed ? { warm: !!pc.warm && pc.expires_at > now, until: pc.expires_at, recache: pc.recache_tokens_if_cold || 0 } : used && !pc ? null : {},
    account: readAccount(), badges: readBadges(input),
    agents: tr.agents.filter(a => a.status === 'running'), todos: tr.todos,
  });
}

// ── Parts. Each returns '' when it has nothing to say. ──
// default mode shows nothing; others are labelled like the native footer.
const MODES = { __proto__: null, auto: ['auto', 'warn'], plan: ['plan', 'info'], acceptEdits: ['accept edits', 'high'], bypassPermissions: ['bypass', 'alert'], dontAsk: ['dont ask', 'alert'] };
export const P = {
  account: d => fg(d.account.color, d.account.name),
  badges: (d, brief) => d.badges.map(b => fg(b.color, `[${brief ? b.short : b.name}${b.mode}]`)).join(' '),
  model: d => bold(fg(T.accent, cut(d.model, 28))),
  agent: d => d.agentName && fg(T.muted, `@${cut(d.agentName, 24)}`),
  mode: d => MODES[d.mode] ? fg(T[MODES[d.mode][1]], MODES[d.mode][0]) : '',
  effort: d => d.effort && fg(T.text, d.effort),
  thinking: d => d.thinking ? fg(T.info, L.thinking) : '',
  fast: d => d.fast ? fg(T.warn, L.fast) : '',
  style: d => d.style && fg(T.place, `style ${cut(d.style, 20)}`),
  dir: (d, text) => link(d.dirUrl, fg(T.text, text)),
  added: d => fg(T.dim, `+${d.added} ${L.dirs}`),
  branch: text => fg(T.place, text),
  tokens: d => fg(T.muted, fmtTok(d.ctx.used)) + (d.ctx.limit ? fg(T.dim, '/' + fmtTok(d.ctx.limit)) : ''),
  reset: (d, q, near) => q?.reset ? fg(T.muted, clock(q.reset, d.now, near)) : '',
  // The quotas that will be full before their reset, at the pace of now, or that are full. Those, not when the credits pay.
  full: d => [['5h', d.q5], [L.week, d.q7]].flatMap(([label, q]) => {
    if (q?.eta != null) return [fg(heat(Math.max(q.pct, 70)), `${label} ${L.around} ${clock(d.now + q.eta, d.now)}`)];
    return q?.pct >= 100 && q.reset > d.now && !(d.credit && !d.credit.spend_limit_reached) ? [fg(T.alert, `${label} ${L.until} ${clock(q.reset, d.now)}`)] : [];
  }),
  // Rich → poor: with the monthly limit, the amount alone, no amount. Red from 90 % of the monthly limit.
  // Stopped (spend_limit_reached, which creditOf also sets for a disabled_reason of a limit): the amount can still change, so ≈.
  credit: d => {
    if (!d.credit) return [];
    const { used_credits, monthly_limit, spend_limit_reached } = d.credit, label = spend_limit_reached ? L.creditStopped : L.credit;
    const color = spend_limit_reached || (monthly_limit !== null && used_credits >= monthly_limit * 0.9) ? T.alert : T.high;
    const amount = `${label} ${spend_limit_reached ? '≈' : ''}${money(used_credits, d.credit)}`;
    return [amount + (monthly_limit === null ? '' : ` / ${money(monthly_limit, d.credit)}`), amount, label].map(s => fg(color, s));
  },
  // Rich → poor.
  newer: d => d.newer ? [...[`Volchan code v${d.newer} ${L.available}`, L.update].map(s => link(`https://github.com/volchan/volchan-code/releases/tag/v${d.newer}`, fg(T.warn, s))), ''] : [''],
  // Two forms. The time of the end stays true while the line is not drawn again.
  cache: ({ cache: c, now }) => {
    if (!c) return ['', ''];
    if (c.warm) return Array(2).fill(`${fg(T.dim, L.cache)} ${fg(T.muted, clock(c.until, now))}`);
    if (c.warm === undefined) return Array(2).fill(fg(T.dim, L.noCache));
    const cold = fg(T.info, L.cold);
    return [c.recache ? cold + fg(T.dim, `, ${fmtTok(c.recache)} ${L.reread}`) : cold, cold];
  },
  // The agents that run and the tasks done, rich → poor. A finished list of tasks is no work.
  work: d => {
    const dot = fg(T.warn, '●'), names = d.agents.map(a => `${dot} ${fg(T.accent, cut(a.type, 24))}`), done = d.todos.filter(t => t.status === 'completed').length;
    const count = done < d.todos.length ? fg(T.text, `${done}/${d.todos.length}`) : '', task = count && `${fg(T.dim, L.task)} ${count}`, join = (sep, ...parts) => parts.filter(Boolean).join(sep);
    if (!names.length) return task ? [task] : [L.idle, L.idleShort].map(s => fg(T.dim, s));
    const more = names[0] + (names.length > 1 ? fg(T.dim, ` +${names.length - 1}`) : ''), some = `${dot} ${fg(T.accent, `${names.length} agent${names.length > 1 ? 's' : ''}`)}`;
    return [join('   ', names.join('  '), task), join('   ', more, task), join(' · ', more, count), join(' · ', some, count), more, some];
  },
};

// ── Entry point ──
// Reads stdin, exposes it to agents (atomic write: tmp + rename), renders, prints.
// STATUSLINE_STATE overrides the target file (tests only).
// Regular files only: a project can hold a link to a device, whose read never ends.
export const readJson = f => { try { return fs.statSync(f).isFile() ? JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')) : null; } catch { return null; } };
// Best effort: some file systems refuse chmod. Windows ignores these modes.
const chmod = (p, mode) => { try { fs.chmodSync(p, mode); } catch {} };
// chmod too: `mode` only applies to a new file.
const writePrivate = (f, s) => { fs.writeFileSync(f, s, { mode: 0o600 }); chmod(f, 0o600); };
// One temp file per process: two of them may write the same file at once. In the sessions folder, where writeSession removes
// what a killed process left.
export const writeJsonAtomic = (f, data) => {
  const tmp = path.join(sessionDir(), `${path.basename(f)}.${process.pid}.tmp`);
  fs.mkdirSync(sessionDir(), { recursive: true, mode: 0o700 });
  try { writePrivate(tmp, JSON.stringify(data)); fs.renameSync(tmp, f); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
};
export const stateFile = () => process.env.STATUSLINE_STATE || path.join(CLAUDE_DIR, 'statusline-input.json');
// statusline-input.json is last-writer-wins across sessions; context is per session, so each session also gets its own copy.
export const sessionDir = () => path.join(path.dirname(stateFile()), 'statusline-sessions');
export const sessionFile = id => /^[\w-]+$/.test(id || '') ? path.join(sessionDir(), id + '.json') : null;
// The last quotas refresh-usage.mjs received. Only it writes them here, and each render adds them to the snapshots: neither
// can lose what the other wrote. In this folder and with captured_at, so that uninstall removes it too.
export const fetchedFile = () => path.join(sessionDir(), 'quotas.json');
const SESSION_TTL_MS = 7 * 86400 * 1000;
function writeSession(snapshot) {
  const file = sessionFile(snapshot.session_id);
  if (!file) return;
  writeJsonAtomic(file, snapshot);
  for (const f of fs.readdirSync(path.dirname(file))) {
    const p = path.join(path.dirname(file), f);
    try { if (Date.now() - fs.statSync(p).mtimeMs > SESSION_TTL_MS) fs.unlinkSync(p); } catch {}
  }
}

// `claude -p --output-format stream-json` reports quotas in a rate_limit_event (utilization 0..1);
// convert them to the status line's rate_limits shape (used_percentage 0..100).
export function quotasFromEvent(event) {
  const windows = event?.rate_limit_info?.unifiedWindows;
  if (!windows) return null;
  const out = Object.fromEntries(['five_hour', 'seven_day'].filter(k => windows[k])
    .map(k => [k, { used_percentage: Math.round(windows[k].utilization * 100), resets_at: windows[k].resetsAt }]));
  return Object.keys(out).length ? out : null;
}

// The same from the answer to get_usage (utilization 0..100, ISO dates), which also has the quotas of one model.
// `model_scoped` is absent when nothing is known about them, empty when the account has none.
export function quotasFromUsage(answer) {
  const limits = answer?.response?.response?.rate_limits;
  const quotaOf = w => ({ used_percentage: Math.round(clampP(w.utilization)), resets_at: Math.round(Date.parse(w.resets_at) / 1000) || null });
  const out = Object.fromEntries(['five_hour', 'seven_day'].filter(k => Number.isFinite(limits?.[k]?.utilization)).map(k => [k, quotaOf(limits[k])]));
  if (!Object.keys(out).length) return null;
  if (Array.isArray(limits.model_scoped)) {
    out.model_scoped = limits.model_scoped.filter(m => Number.isFinite(m?.utilization)).map(m => ({ display_name: m.display_name, ...quotaOf(m) }));
  }
  return out;
}

// The paid usage credits, from extra_usage of the same answer: null when they are off or when a value is not as expected.
// Amounts are in the smallest unit of the currency. No monthly limit is null.
// Not known: whether a reached limit turns is_enabled off. So credits that were spent and then stopped by a limit still count.
export function creditOf(extra) {
  const { is_enabled, used_credits, monthly_limit, currency, decimal_places, spend_limit_reached, disabled_reason } = extra ?? {};
  const reached = spend_limit_reached === true || ['out_of_credits', 'org_level_disabled_until'].includes(disabled_reason);
  const amount = n => Number.isFinite(n) && n >= 0 && n <= 1e12;
  if (!(is_enabled === true || (reached && used_credits > 0)) || !amount(used_credits) || !(monthly_limit === null || amount(monthly_limit))) return null;
  if (typeof currency !== 'string' || !/^[A-Za-z]{3}$/.test(currency) || ![0, 1, 2, 3, 4].includes(decimal_places)) return null;
  return { is_enabled: is_enabled === true, used_credits, monthly_limit, currency, decimal_places, spend_limit_reached: reached };
}
// Only for 10 minutes, and within the month (UTC): the amount moves with each message, and starts again at 0 each month.
function freshCredit(source, now) {
  const at = source?.extra_usage_captured_at, month = s => new Date(s * 1000).toISOString().slice(0, 7);
  return Number.isFinite(at) && Math.abs(now - at) < 600 && month(at) === month(now) ? creditOf(source.extra_usage) : null;
}

// The rows that can be shown: a name in Latin letters (one cell each, no escape code) and a window that has not reset.
// A window without a reset time ends 7 days after it was received.
function modelQuotas(source, now) {
  const rows = source?.rate_limits?.model_scoped;
  return (Array.isArray(rows) ? rows : []).flatMap(m => {
    const display_name = typeof m?.display_name === 'string' ? strip(m.display_name).replace(/[^\x20-\x7e\u00c0-\u024f]/g, '').trim().slice(0, 20) : '';
    const resets_at = Number.isFinite(m?.resets_at) ? m.resets_at : null;
    if (!display_name || !Number.isFinite(m.used_percentage) || !((resets_at ?? source.model_scoped_captured_at + 7 * 86400) > now)) return [];
    return [{ display_name, used_percentage: clampP(m.used_percentage), resets_at }];
  }).slice(0, 5);
}

// Quotas only arrive with an API response (none at session start), and are account-wide: when the input has none,
// keep the windows that have not reset yet, from the previous snapshot or the last refresh. Those of one model never are in
// the input: they come from the last refresh, else from the previous snapshot. Timestamps let readers judge freshness.
export function withQuotaStamp(input, prev, now, fetched = null) {
  const out = { ...input, captured_at: now }, scoped = fetched?.model_scoped_captured_at ? fetched : prev;
  const last = (fetched?.rate_limits_captured_at ?? 0) >= (prev?.rate_limits_captured_at ?? 1) ? fetched : prev;
  const { model_scoped: _, ...limits } = input.rate_limits || Object.fromEntries(Object.entries(last?.rate_limits || {}).filter(([, w]) => w?.resets_at > now));
  const models = modelQuotas(scoped, now);
  if (models.length) { limits.model_scoped = models; out.model_scoped_captured_at = scoped.model_scoped_captured_at; }
  const credit = freshCredit(fetched, now);
  if (credit) Object.assign(out, { extra_usage: credit, extra_usage_captured_at: fetched.extra_usage_captured_at });
  if (!input.rate_limits && !Object.keys(limits).length) return out;
  return { ...out, rate_limits: limits, rate_limits_captured_at: input.rate_limits ? now : last?.rate_limits_captured_at ?? null };
}

// Runs `work` for one process at a time, else gives false: also when it fails. A lock that a killed process left is removed
// after a minute.
export function locked(lock, work) {
  try { fs.closeSync(fs.openSync(lock, 'wx', 0o600)); } catch {
    try { if (Math.abs(Date.now() - fs.statSync(lock).mtimeMs) > 60000) fs.unlinkSync(lock); } catch {}
    return false;
  }
  try { return work(); } catch { return false; } finally { try { fs.unlinkSync(lock); } catch {} }
}

// True for one render or hook every 5 minutes, all sessions together, whether its refresh works or not.
function claimRefresh(now) {
  const tried = path.join(sessionDir(), 'refresh.json');
  const due = () => !(Math.abs(now - readJson(tried)?.captured_at) < 300);
  return due() && locked(path.join(sessionDir(), 'refresh.lock'), () => {
    if (!due()) return false;
    writeJsonAtomic(tried, { captured_at: now });
    return true;
  });
}

// Detached: the caller ends without waiting. refresh-usage.mjs sets STATUSLINE_REFRESH for the claude it runs.
export function refreshInBackground(now) {
  if (process.env.STATUSLINE_REFRESH || !claimRefresh(now)) return;
  // By the path the caller was called with (statusline/ or hooks/), not where a link leads: it tells the account (claudeDir).
  const script = path.join(path.dirname(process.argv[1]), '..', 'statusline', 'refresh-usage.mjs');
  spawn(process.execPath, [script, '--background'], { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref();
}

export async function run(meta, render) {
  if (!process.argv[1] || pathToFileURL(fs.realpathSync(process.argv[1])).href !== meta.url) return; // imported, not executed
  const raw = fs.readFileSync(0, 'utf8');
  let input;
  try { input = JSON.parse(raw); } catch { return; } // empty/broken stdin: print nothing and, above all, never wipe the quota file
  const state = stateFile(), now = Math.floor(Date.now() / 1000);
  const snapshot = withQuotaStamp(input, readJson(state), now, readJson(fetchedFile()));
  try { writeJsonAtomic(state, snapshot); } catch {}
  try { writeSession(snapshot); } catch {}
  T = paletteFor(input.workspace?.project_dir);
  const data = await collect(snapshot);
  // Only the folders this status line fills, never their parents. No umask: shared parents would inherit it.
  // config-cache: an older version filled it.
  for (const dir of [sessionDir(), ...['transcript-cache', 'config-cache'].map(c => path.join(CLAUDE_DIR, 'plugins', 'claude-hud', c))]) chmod(dir, 0o700);
  const lines = render(data);
  process.stdout.write(lines.filter(Boolean).map(l => l + '\x1b[0m').join('\n'));
  if (input.rate_limits || data.credit) refreshInBackground(now);
}
