// Status line v2 — shared data + drawing helpers for every variant. Node only (no pwsh spawn).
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
// followed), if Claude Code keeps an account in it. Set for the parsers in ./hud and the refresh, but never to the default folder,
// whatever path leads there: Claude Code would use another login.
function claudeDir() {
  if (process.env.CLAUDE_CONFIG_DIR) return process.env.CLAUDE_CONFIG_DIR;
  const from = process.argv[1] && path.dirname(path.dirname(process.argv[1]));
  if (!from || real(from) === real(DEFAULT_DIR) || !['.claude.json', 'settings.json'].every(f => fs.existsSync(path.join(from, f)))) return DEFAULT_DIR;
  return process.env.CLAUDE_CONFIG_DIR = from;
}
export const CLAUDE_DIR = claudeDir();

// ── Herdr palette (settings.json → colors, text tokens from the « Herdr setup » design system), as truecolor ──
export const T = {
  fg: '#e7e9ef',      // t.foreground
  muted: '#a9aebb',   // t.muted
  dim: '#868c9b',     // t.dim
  accent: '#a29bfe',  // t.accent
  ok: '#00b894',      // ansi2
  warn: '#fdcb6e',    // ansi3 / working
  orange: '#fea172',  // midpoint ansi3 → ansi9
  err: '#ff7675',     // ansi9 / blocked (ansi1 #d63031 is too dark as text on the background)
  done: '#74b9ff',    // done (ansi12)
  cyan: '#81ecec',    // ansi14
  bg: '#161b29',      // background / chrome
  track: '#404450',   // t.border (#ffffff2e) flattened on the background
};
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export const fg = (h, s) => s === '' ? '' : `\x1b[38;2;${rgb(h).join(';')}m${s}\x1b[39m`;
export const bg = (h, s) => `\x1b[48;2;${rgb(h).join(';')}m${s}\x1b[49m`;
export const bold = s => `\x1b[1m${s}\x1b[22m`;
// Herdr tints (token + alpha) have no terminal equivalent: blend on the background instead.
export const tint = (h, a = 0.2) => '#' + rgb(h).map((v, i) => Math.round(v * a + rgb(T.bg)[i] * (1 - a)).toString(16).padStart(2, '0')).join('');
export const strip = s => s.replace(/\x1b\[[0-9;]*m|\x1b\]8;;[^\x1b]*\x1b\\/g, '');

// ── Cells a terminal gives to a text. ──
// shortcut: a table of ranges, not the whole of East Asian Width. Not covered: ambiguous-width signs (counted 1), wide signs
// of other blocks, and terminals that draw a joined emoji as its parts.
const ONE_CELL = /^[\x20-\x7e\xa0-\u02ff\u2010-\u2027\u20a0-\u20bf\u2190-\u22ff\u2500-\u25fc\u2713\u2717]*$/; // all our own signs: no segmenting
const EMOJI = /\p{Emoji_Presentation}|\p{Extended_Pictographic}\ufe0f|\ufe0f\u20e3/u; // one sign of 2 cells, joined parts included
const NO_CELL = /[\p{Mn}\p{Me}\p{Cf}\u1160-\u11ff\ud7b0-\ud7ff]/u; // accents, joiners, the vowels and finals of a decomposed Hangul syllable
const WIDE = /[\u1100-\u115f\u2329\u232a\u2e80-\u303e\u3041-\u33ff\u3400-\u4dbf\u4e00-\ua4cf\ua960-\ua97f\uac00-\ud7a3\uf900-\ufaff\ufe10-\ufe19\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{16fe0}-\u{18cff}\u{1aff0}-\u{1b16f}\u{1f200}-\u{1f2ff}\u{20000}-\u{3fffd}]/u;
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
export const lpad = (s, n) => ' '.repeat(Math.max(0, n - vlen(s))) + s;
// The first signs of a text that fit in n cells: a sign is never cut in the middle.
function head(s, n) {
  let out = '';
  for (const { segment: g } of signs(s)) {
    if ((n -= cells(g)) < 0) break;
    out += g;
  }
  return out;
}
// A value that is not text is written as text: the transcript keeps what the model gave.
export const cut = (s, n) => vlen(s = String(s ?? '')) <= n ? s : head(s, Math.max(1, n - 1)) + '…';

// Hard clip of an ANSI string to w visible cells (last resort, after fit()).
export function clip(s, w) {
  if (vlen(s) <= w) return s;
  let out = '', left = w - 1, full = false;
  // Escape codes are at the odd places: all of them stay.
  s.split(/(\x1b\[[0-9;]*m|\x1b\]8;;[^\x1b]*\x1b\\)/).forEach((part, i) => {
    if (i % 2) out += part;
    else if (!full) {
      const kept = head(part, Math.max(0, left));
      out += kept;
      left -= vlen(kept);
      full = kept !== part;
    }
  });
  return out + '…';
}
// Drop the least important parts (highest prio number) until the row fits in w cells.
export function fitSplit(w, parts, sep = ' ') {
  parts = parts.filter(p => p && p[0]);
  const join = () => parts.map(p => p[0]).join(sep), dropped = [];
  while (parts.length > 1 && vlen(join()) > w) {
    let i = 0;
    parts.forEach((p, k) => { if (p[1] >= parts[i][1]) i = k; });
    dropped.unshift(parts.splice(i, 1)[0]);
  }
  return [clip(join(), w), dropped];
}
export const fit = (w, parts, sep) => fitSplit(w, parts, sep)[0];
// First candidate (rich → poor) that fits.
export const firstFit = (w, ...cands) => { let s = ''; for (const f of cands) { s = f(); if (vlen(s) <= w) return s; } return clip(s, w); };

// ── Value colours: green → yellow → orange → red ──
export const heat = p => p >= 85 ? T.err : p >= 70 ? T.orange : p >= 50 ? T.warn : T.ok;
const clampP = p => Math.min(100, Math.max(0, p || 0));
const BAR = { block: ['█', '░', T.dim], thin: ['━', '━', T.track], dot: ['●', '○', T.track] };
export function bar(p, n, style = 'block') {
  if (n <= 0) return '';
  const [on, off, offCol] = BAR[style];
  const f = p > 0 ? Math.max(1, Math.round(clampP(p) / 100 * n)) : 0;
  return fg(heat(p), on.repeat(f)) + fg(offCol, off.repeat(n - f));
}
// Eighth-block bar on a solid track: n cells, 8 steps per cell.
export function fineBar(p, n) {
  const e = Math.round(clampP(p) / 100 * n * 8), full = Math.floor(e / 8), rem = e % 8;
  return bg(T.track, fg(heat(p), '█'.repeat(full) + (rem ? ' ▏▎▍▌▋▊▉'[rem] : '')) + ' '.repeat(n - full - (rem ? 1 : 0)));
}
export const spark = p => fg(heat(p), '▁▂▃▄▅▆▇█'[Math.min(7, Math.floor(clampP(p) / 12.5))]);
export const pct = p => bold(fg(heat(p), `${Math.round(p)}%`));

// ── Labels: `lang` next to this file holds `en` or `fr` (the installer asks); English when absent. ──
const LABELS = {
  en: { locale: 'en', credit: 'credit', creditStopped: 'credits stopped', thinking: 'thinking', fast: 'fast', dirs: 'dirs', fullIn: 'full in', pace: ' at this pace', atReset: 'at reset', warm: 'warm, expires in ', available: 'available',
    cold: 'cold', reread: 'to re-read', rules: 'rules', bg: ' (bg)', tasks: 'tasks', day: 'd', week: '7d', personal: 'Personal', days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] },
  fr: { locale: 'fr', credit: 'crédit', creditStopped: 'crédits arrêtés', thinking: 'pensée', fast: 'rapide', dirs: 'dossiers', fullIn: 'plein dans', pace: ' à ce rythme', atReset: 'au reset', warm: 'chaud, expire dans ', available: 'dispo',
    cold: 'froid', reread: 'à relire', rules: 'règles', bg: ' (fond)', tasks: 'tâches', day: 'j', week: '7j', personal: 'Perso', days: ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'] },
};
const lang = (() => { try { return fs.readFileSync(new URL('./lang', import.meta.url), 'utf8').trim(); } catch { return 'en'; } })();
export const L = LABELS[lang] || LABELS.en;

// ── Formatting ──
export const fmtDur = s => {
  s = Math.max(0, Math.round(s));
  const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
  return d ? `${d}${L.day}${h}h` : h ? `${h}h${String(m).padStart(2, '0')}` : m ? `${m}m` : `${s}s`;
};
export const fmtTok = n => n >= 1e6 ? `${(n / 1e6).toFixed(n % 1e6 ? 1 : 0)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n);
// Whole units, rounded down so that a limit never looks reached too early; the cents of an amount under 10. Plain spaces: one cell each.
const money = (amount, { currency, decimal_places }) => {
  const value = amount / 10 ** decimal_places, digits = value >= 10 || Number.isInteger(value) ? 0 : decimal_places;
  const format = new Intl.NumberFormat(L.locale, { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits });
  return format.format(digits ? value : Math.floor(value)).replace(/\s/g, ' ');
};
export const clock = (epoch, now) => {
  const t = new Date(epoch * 1000), hm = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
  return t.toDateString() === new Date(now * 1000).toDateString() ? hm : `${L.days[t.getDay()]} ${hm}`;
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
// As Claude Code reads it: user, project, then local settings, the last one to name a plugin wins. A disabled or removed
// plugin leaves its mode files behind.
function pluginEnabled(name, proj) {
  const local = proj ? ['settings.json', 'settings.local.json'].map(f => path.join(proj, '.claude', f)) : [];
  const set = Object.assign({}, ...[path.join(CLAUDE_DIR, 'settings.json'), ...local].map(f => readJson(f)?.enabledPlugins));
  return Object.entries(set).some(([id, on]) => on && id.startsWith(name + '@'));
}
function readBadges(input) {
  const out = [];
  // The mode of this session first, 'off' included: the shared file holds the last mode set in any session, and `claude -p` removes it.
  const sid = /^[\w-]{1,128}$/.test(input.session_id || '') ? input.session_id : null;
  const cm = (sid && readFlag(path.join(CLAUDE_DIR, '.caveman-sessions', sid + '.mode'))) ?? readFlag(path.join(CLAUDE_DIR, '.caveman-active'));
  if (Object.hasOwn(CAVE_BADGES, cm)) out.push({ ...CAVE_BADGES[cm], color: T.orange });
  // As ponytail reads it: in a project, off is a missing file, and the shared one holds the last mode of any project.
  // Its project comes from the variable that hooks get too: after /cd, project_dir is the new folder and the variable is not.
  const proj = input.workspace?.project_dir, key = process.env.CLAUDE_PROJECT_DIR?.trim() || proj;
  const flag = key ? path.join('ponytail-modes', crypto.createHash('sha256').update(path.normalize(key)).digest('hex')) : '.ponytail-active';
  const pm = readFlag(path.join(CLAUDE_DIR, flag));
  if (pm && pm !== 'off' && pluginEnabled('ponytail', proj)) out.push({ name: 'PONYTAIL', short: 'PONY', mode: pm === 'full' ? '' : ':' + pm.toUpperCase(), color: T.ok });
  const personal = path.relative(DEFAULT_DIR, CLAUDE_DIR) === '', account = personal ? L.personal : accountName(CLAUDE_DIR);
  out.unshift({ name: account, short: account, mode: '', color: personal ? '#fd79a8' : T.done, plain: true });
  // herdr session-bar mod reads <terminal>.account to label the tab; only write on change.
  const term = process.env.HC_TERMINAL_ID;
  if (term && /^[\w-]+$/.test(term)) {
    const f = path.join(os.homedir(), '.local', 'state', 'herdr-session-bar', term + '.account');
    try { if (fs.readFileSync(f, 'utf8') !== account) throw 0; } catch { try { fs.mkdirSync(path.dirname(f), { recursive: true }); writePrivate(f, account); } catch {} }
  }
  return out;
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

// Tools / agents / todos / config counts: claude-hud 0.1.0's own parsers, vendored in ./hud (MIT) so every machine
// works whatever hud version is installed (0.15+ bundles them into one file with another API).
const hudModule = name => import(new URL('./hud/' + name, import.meta.url).href);
const EMPTY_ACTIVITY = { tools: [], agents: [], todos: [] };
// The newer version of this setup to mention, or ''. Only read: the hook looks it up. By the path of the command, as for the refresh. hooks/ may lack it.
const newerSetup = () => import(pathToFileURL(path.join(path.dirname(process.argv[1]), '..', 'hooks', 'volchan-new-version.mjs')).href)
  .then(m => m.newerVersion(CLAUDE_DIR)?.latest ?? '').catch(() => '');

// Burn rate: linear projection of a quota window from "used % so far" vs "time elapsed in the window".
export function quota(q, windowSec, now) {
  if (!q || q.used_percentage == null) return null;
  const p = q.used_percentage, left = Math.max(0, (q.resets_at || 0) - now), elapsed = windowSec - left;
  const out = { pct: p, reset: q.resets_at, left, proj: null, eta: null };
  if (q.resets_at && elapsed > windowSec * 0.05 && p >= 1) {
    out.proj = p * windowSec / elapsed;
    const eta = (100 - p) * elapsed / p;
    if (p < 100 && out.proj >= 110) out.eta = eta; // limit clearly reached before the reset at the current pace (10 % margin: early-window noise)
  }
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
// The credits, while a quota is full: they pay for what goes on. The quota of one model counts only when the session runs on it.
function creditInUse(input, { q5, q7, models }, now) {
  const model = words(`${input.model?.id} ${input.model?.display_name}`);
  const full = [q5, q7, ...models.filter(m => model.includes(words(m.name)))].some(q => q?.pct >= 100 && (q.reset == null || q.reset > now));
  return full ? freshCredit(input, now) : null;
}

// From the path as received: the text next to a link can lose characters, its address cannot.
const folderUrl = dir => { try { return pathToFileURL(dir).href; } catch { return ''; } };

export async function collect(input, { now = Date.now() / 1000, w = width() } = {}) {
  const cw = input.context_window || {}, cu = cw.current_usage || {}, cost = input.cost || {}, pc = input.prompt_cache || {};
  const cwd = input.workspace?.current_dir || input.cwd || process.cwd();
  const [tr, cfg, newer] = await Promise.all([
    hudModule('transcript.js').then(m => m.parseTranscript(input.transcript_path)).catch(() => EMPTY_ACTIVITY),
    hudModule('config-reader.js').then(m => m.countConfigs(cwd)).catch(() => null),
    newerSetup(),
  ]);
  const used = (cu.input_tokens || 0) + (cu.cache_creation_input_tokens || 0) + (cu.cache_read_input_tokens || 0);
  const cacheLeft = (pc.expires_at || 0) - now;
  const quotas = {
    q5: quota(input.rate_limits?.five_hour, 5 * 3600, now),
    q7: quota(input.rate_limits?.seven_day, 7 * 86400, now),
    models: (input.rate_limits?.model_scoped ?? []).map(m => ({ name: m.display_name, ...quota(m, 7 * 86400, now) })),
  };
  // The one place that makes names, paths and texts plain: the parts below draw them as they are.
  return plain({
    now, w,
    model: input.model?.display_name || input.model?.id || '?',
    effort: typeof input.effort === 'string' ? input.effort : input.effort?.level || '',
    thinking: !!input.thinking?.enabled, fast: !!input.fast_mode,
    style: input.output_style?.name && input.output_style.name !== 'default' ? input.output_style.name : '',
    mode: input.permission_mode || readMode(input.transcript_path),
    vim: input.vim?.mode || '', agentName: input.agent?.name || '',
    version: input.version || '', newer,
    cwd, dirName: path.basename(cwd), dirUrl: folderUrl(cwd), repo: input.workspace?.repo || null, added: input.workspace?.added_dirs?.length || 0,
    worktree: input.workspace?.git_worktree || '',
    session: input.session_name || tr.sessionName || '',
    durSec: (cost.total_duration_ms || 0) / 1000,
    apiPct: cost.total_duration_ms ? Math.round(100 * (cost.total_api_duration_ms || 0) / cost.total_duration_ms) : null,
    add: cost.total_lines_added || 0, del: cost.total_lines_removed || 0,
    ctx: { pct: cw.used_percentage ?? 0, used, size: cw.context_window_size || 0, limit: contextLimit(used, cw.used_percentage) },
    ...quotas, credit: creditInUse(input, quotas, now),
    cache: pc.caching_observed ? {
      warm: !!pc.warm && cacheLeft > 0, left: cacheLeft, ttl: pc.ttl || '', hit: Math.round((pc.hit_ratio ?? 0) * 100),
      misses: pc.misses || 0, recache: pc.recache_tokens_if_cold || 0,
    } : null,
    branch: readBranch(cwd),
    badges: readBadges(input),
    cfg,
    tools: tr.tools || [], agents: tr.agents || [], todos: tr.todos || [],
    outTokens: tr.sessionTokens?.outputTokens || 0,
    compactedAt: tr.lastCompactBoundaryAt ? new Date(tr.lastCompactBoundaryAt).getTime() / 1000 : null,
  });
}

// ── Reusable parts (French labels, herdr tokens). Each returns '' when it has nothing to say. ──
const dot = fg(T.dim, '·');
export const SEP = ` ${fg(T.track, '│')} `;
// default mode shows nothing; others are labelled like the native footer.
const MODES = { __proto__: null, auto: ['auto', T.warn], plan: ['plan', T.done], acceptEdits: ['accept edits', T.orange], bypassPermissions: ['bypass', T.err], dontAsk: ['dont ask', T.err] };
export const P = {
  account: d => d.badges.filter(b => b.plain).map(b => fg(b.color, b.name)).join(''),
  badges: (d, short) => d.badges.filter(b => !b.plain).map(b => fg(b.color, `[${short ? b.short : b.name}${b.mode}]`)).join(' '),
  model: d => bold(fg(T.accent, d.model)),
  flags: d => [MODES[d.mode] && fg(MODES[d.mode][1], MODES[d.mode][0]), d.effort && fg(T.fg, d.effort), d.thinking && fg(T.done, L.thinking), d.fast && fg(T.warn, L.fast),
    d.style && fg(T.cyan, `style ${d.style}`), d.vim && fg(T.muted, d.vim), d.agentName && fg(T.muted, `@${d.agentName}`)].filter(Boolean).join(` ${dot} `),
  dir: (d, n = 28) => link(d.dirUrl, fg(T.fg, cut(d.dirName, n))) + (d.added ? fg(T.dim, ` +${d.added} ${L.dirs}`) : ''),
  repo: d => d.repo ? link(`https://${d.repo.host}/${d.repo.owner}/${d.repo.name}`, fg(T.muted, `${d.repo.owner}/${d.repo.name}`)) : '',
  branch: (d, n = 24) => fg(T.cyan, cut(d.branch, n)),
  session: (d, n = 36) => d.session ? fg(T.muted, cut(d.session, n)) : '',
  dur: d => fg(T.muted, fmtDur(d.durSec)),
  api: d => d.apiPct == null ? '' : fg(T.dim, `API ${d.apiPct}%`),
  lines: d => d.add || d.del ? `${fg(T.ok, `+${d.add}`)} ${fg(T.err, `−${d.del}`)}` : '',
  tokens: d => fg(T.muted, fmtTok(d.ctx.used)) + (d.ctx.limit ? fg(T.dim, '/' + fmtTok(d.ctx.limit)) : ''),
  reset: (d, q) => q?.reset ? fg(T.muted, clock(q.reset, d.now)) : '',
  // 'warn' = only when the limit comes before the reset (quiet by default); 'all' = always.
  proj: (q, mode = 'warn', long = false, label = '') => !q ? '' : q.eta != null ? fg(heat(Math.max(q.pct, 70)), `▲ ${label && label + ' '}${L.fullIn} ${fmtDur(q.eta)}${long ? L.pace : ''}`)
    : mode === 'all' && q.proj != null ? fg(T.dim, `≈${Math.round(q.proj)}% ${L.atReset}`) : '',
  // Red from 90 % of the monthly limit. No limit, or short: the amount spent alone.
  // Stopped (spend_limit_reached, which creditOf also sets for a disabled_reason of a limit): the amount can still change, so ≈.
  credit: (d, short = false) => {
    if (!d.credit) return '';
    const { used_credits: used, monthly_limit: limit, spend_limit_reached } = d.credit;
    return fg(spend_limit_reached || (limit !== null && used >= limit * 0.9) ? T.err : T.orange,
      `${spend_limit_reached ? `${L.creditStopped} ≈` : `${L.credit} `}${money(used, d.credit)}${limit === null || short ? '' : ` / ${money(limit, d.credit)}`}`);
  },
  cache: (d, long = false) => !d.cache ? '' : d.cache.warm
    ? `${fg(T.ok, '●')} ${fg(T.muted, `${long ? L.warm : ''}${fmtDur(d.cache.left)}`)} ${fg(T.dim, `${d.cache.hit}%`)}`
    : `${fg(T.done, '○')} ${fg(T.done, L.cold)}${d.cache.recache ? fg(T.dim, ` ${fmtTok(d.cache.recache)} ${L.reread}`) : ''}`,
  counts: d => !d.cfg ? '' : fg(T.dim, [d.cfg.claudeMdCount && `${d.cfg.claudeMdCount} CLAUDE.md`, d.cfg.rulesCount && `${d.cfg.rulesCount} ${L.rules}`,
    d.cfg.mcpCount && `${d.cfg.mcpCount} MCP`, d.cfg.hooksCount && `${d.cfg.hooksCount} hooks`].filter(Boolean).join(' · ')),
  version: d => d.version ? fg(T.dim, `v${d.version}`) : '',
  newer: d => d.newer ? fg(T.warn, `Volchan code v${d.newer} ${L.available}`) : '',
  // Static state marks (herdr: no spinner): ● running (amber), ✓ done (green), ✗ error (red).
  tools: (d, max = 4) => {
    const short = n => /^mcp__.+__.+$/.test(n) ? n.split('__').pop() : n;
    const run = d.tools.filter(t => t.status === 'running').slice(-2)
      .map(t => `${fg(T.warn, '●')} ${fg(T.fg, short(t.name))}${t.target ? fg(T.dim, ` ${cut(String(t.target).replace(/\\/g, '/').split('/').pop(), 20)}`) : ''}`);
    const counts = new Map();
    for (const t of d.tools) if (t.status !== 'running') counts.set(t.name, (counts.get(t.name) || 0) + 1);
    const done = [...counts].sort((a, b) => b[1] - a[1]);
    const errs = d.tools.filter(t => t.status === 'error').length;
    return [...run, ...done.slice(0, max).map(([n, c]) => `${fg(T.ok, '✓')} ${fg(T.muted, short(n))} ${fg(T.dim, `×${c}`)}`),
      done.length > max && fg(T.dim, `+${done.length - max}`), errs && fg(T.err, `✗${errs}`)].filter(Boolean).join('  ');
  },
  agentList: d => { const run = d.agents.filter(a => a.status === 'running'); return [...run, ...d.agents.filter(a => a.status !== 'running').slice(-2)].slice(0, 3); },
  agent: (d, a, n = 32) => {
    const end = a.endTime ? new Date(a.endTime).getTime() / 1000 : d.now;
    return `${a.status === 'running' ? fg(T.warn, '●') : fg(T.ok, '✓')} ${fg(T.accent, a.type)}${a.background ? fg(T.dim, L.bg) : ''}` +
      `${a.description ? fg(T.muted, ` ${cut(a.description, n)}`) : ''} ${fg(T.dim, fmtDur(end - new Date(a.startTime).getTime() / 1000))}`;
  },
  agents: (d, n) => P.agentList(d).map(a => P.agent(d, a, n)).join('  '),
  todos: (d, n = 30, barN = 5) => {
    if (!d.todos.length) return '';
    const doneN = d.todos.filter(t => t.status === 'completed').length, cur = d.todos.find(t => t.status === 'in_progress');
    const b = barN ? fg(T.accent, '█'.repeat(Math.round(doneN / d.todos.length * barN))) + fg(T.dim, '░'.repeat(barN - Math.round(doneN / d.todos.length * barN))) + ' ' : '';
    return `${fg(T.dim, L.tasks)} ${b}${fg(T.fg, `${doneN}/${d.todos.length}`)}${cur ? fg(T.muted, ` ${cut(cur.content, n)}`) : doneN === d.todos.length ? fg(T.ok, ' ✓') : ''}`;
  },
  // Compact activity counters for one-line layouts.
  activityShort: d => {
    const r = d.tools.filter(t => t.status === 'running').length + d.agents.filter(a => a.status === 'running').length;
    const doneN = d.todos.filter(t => t.status === 'completed').length;
    return [r && fg(T.warn, `●${r}`), d.tools.length && fg(T.ok, `✓${d.tools.filter(t => t.status !== 'running').length}`),
      d.todos.length && fg(T.accent, `${doneN}/${d.todos.length}`)].filter(Boolean).join(' ');
  },
  // Gauge: label + bar + % (+ extras). n = bar cells (0 = none).
  gauge: (label, p, n, style = 'block') => [fg(T.dim, label), bar(p, n, style), pct(p)].filter(Boolean).join(' '),
};
export const hasActivity = d => d.tools.length || d.agents.length || d.todos.length;

// ── Entry point shared by every variant file ──
// Reads stdin, exposes it to agents (atomic write: tmp + rename), renders, prints.
// STATUSLINE_STATE overrides the target file (tests only).
export const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } };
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
  const data = await collect(snapshot);
  // Only the folders this status line fills, never their parents. No umask: shared parents would inherit it.
  for (const dir of [sessionDir(), ...['transcript-cache', 'config-cache'].map(c => path.join(CLAUDE_DIR, 'plugins', 'claude-hud', c))]) chmod(dir, 0o700);
  const lines = render(data);
  process.stdout.write(lines.filter(Boolean).map(l => l + '\x1b[0m').join('\n'));
  if (input.rate_limits || data.credit) refreshInBackground(now);
}
