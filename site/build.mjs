// Builds the web page in a folder, from site/template.html and what the repo holds: node site/build.mjs <folder>
// The themes, the numbers and the pictures come from the setup itself. It stops when one of them cannot be read.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..');
const to = process.argv[2] && path.resolve(process.argv[2]);
if (!to) { console.error('usage: node site/build.mjs <folder>'); process.exit(1); }
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

// An empty home: what this machine has, such as herdr, does not count.
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'volchan-page-'));
process.on('exit', () => fs.rmSync(home, { recursive: true, force: true }));
Object.assign(process.env, { HOME: home, USERPROFILE: home });
for (const name of Object.keys(process.env)) if (/^(CLAUDE|HC_|COLORFGBG|NODE_OPTIONS)/.test(name)) delete process.env[name];

const load = file => import(pathToFileURL(path.join(root, file)).href);
const { PALETTES, paletteOf } = await load('home/statusline/lib.mjs');
const { countOf } = await load('setup/files.mjs');
const { marketplaceOf, plugins } = await load('setup/merge.mjs');
const { END, LOOP, look, rgb } = await load('setup/intro.mjs');

const num = n => +n.toFixed(1);
const escape = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const hex = values => `#${values.map(v => Number(v).toString(16).padStart(2, '0')).join('')}`;
const groundOf = picture => /<rect width="100%" height="100%"[^>]*fill="(#\w+)"/.exec(picture)[1];
const svg = (name, width, height, body) =>
  `<svg class="${name}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="session-alt" font-size="14">${body}</svg>`;
function contrast(a, b) {
  const light = colour => rgb(colour).map(v => v / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const [high, low] = [light(a), light(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

// ── Themes ──
const BARS = ['ok', 'warn', 'high', 'alert'];
const ROLES = ['text', 'muted', 'dim', 'frame', 'personal', 'info', 'accent', 'place', ...BARS];
const session = read('docs/claude-code.svg');
// The theme `auto`, as docs/claude-code.svg draws it: nothing under the message and the diff, and each changed line all in its colour.
const byDefault = {
  slug: 'default', name: 'Default', base: 'dark', ground: groundOf(session), roles: PALETTES.dark,
  more: {
    selected: '#252a38', message: 'transparent', added: 'transparent', removed: 'transparent',
    addedText: 'var(--ok)', removedText: 'var(--alert)', number: 'var(--dim)',
  },
};

function themeOf(file) {
  const theme = JSON.parse(read(`home/themes/${file}`)), { name, base, overrides } = theme, roles = paletteOf(theme);
  // inverseText is the background that a theme is made for.
  assert(name && roles && overrides.inverseText && ['dark', 'light'].includes(base), `home/themes/${file}: no name, base or colours`);
  const { userMessageBackground: message, diffAdded: added, diffRemoved: removed } = overrides;
  const isReadable = [added, removed].every(ground => contrast(roles.muted, ground) >= 4.5);
  return {
    slug: file.replace(/^volchan-|\.json$/g, ''), name, base, ground: overrides.inverseText, roles,
    more: {
      selected: message, message, added, removed,
      addedText: 'var(--text)', removedText: 'var(--text)', number: isReadable ? 'var(--muted)' : 'var(--text)',
    },
  };
}
// In the order of docs/themes.svg. One that is not in it yet comes last.
const drawn = [...read('docs/themes.svg').matchAll(/✻ <\/text><text[^>]*>([^<]+)/g)].map(([, name]) => name);
const placeOf = ({ name }) => (drawn.includes(name) ? drawn.indexOf(name) : drawn.length);
const ours = fs.readdirSync(path.join(root, 'home/themes')).filter(file => file.endsWith('.json')).sort().map(themeOf)
  .sort((a, b) => placeOf(a) - placeOf(b));
const themes = [byDefault, ...ours];

function styleOf({ slug, ground, roles, more }) {
  const bars = BARS.map(level => [`${level}Bar`, roles[`${level}Bar`] ?? roles[level]]);
  const all = [['ground', ground], ...ROLES.map(role => [role, roles[role]]), ...bars, ...Object.entries(more)];
  const values = all.map(([name, value]) => `--${name}:${value}`).join(';');
  return `:root:has(#theme-${slug}:checked) .terminal, .swatch-${slug} { ${values} }`;
}
const painted = [...ROLES, ...BARS.map(level => `${level}Bar`), ...Object.keys(byDefault.more)];
const themeStyles = [...themes.map(styleOf), painted.map(name => `.c-${name} { fill: var(--${name}) }`).join(' ')].join('\n');

const dots = ['accent', 'place', 'okBar', 'warnBar'].map(name => `<b style="background:var(--${name})"></b>`).join('');
const choiceOf = ({ slug, name }) => [
  `\n        <label class="choice swatch-${slug}">`,
  `<input type="radio" name="theme" id="theme-${slug}" autocomplete="off"${slug === 'default' ? ' checked' : ''}>`,
  `<span class="dots" aria-hidden="true">${dots}</span>${escape(name)}</label>`,
].join('');
const choices = base => `${themes.filter(theme => theme.base === base).map(choiceOf).join('')}\n      `;

// ── The session ──
const CW = 8.4, ROW = 20;
const back = (x, y, width, name) => `<rect x="${x}" y="${y - 14.5}" width="${num(width)}" height="${ROW}" class="c-${name}"/>`;
// The dots of a gauge, two or more, can be brighter than a text.
const classOf = (role, text) => `c-${role}${/^●{2,}/.test(text) ? 'Bar' : ''}`;

// docs/claude-code.svg, with the name of a role in place of each colour. Its last rows are empty: they go.
function wideSession() {
  const roleOf = Object.fromEntries(ROLES.map(role => [byDefault.roles[role], role]));
  const text = session.replace(/<svg[^>]*>|<\/svg>\s*|<rect width="100%"[^>]*>/g, '')
    .replace(`fill="${byDefault.more.selected}"`, 'class="c-selected"')
    .replace(/<text ([^>]*?)fill="(#\w+)"([^>]*)>([^<]*)/g, (_, start, colour, end, inside) => {
      assert(roleOf[colour], `docs/claude-code.svg: ${colour} is not in the dark palette`);
      return `<text ${start}class="${classOf(roleOf[colour], inside)}"${end}>${inside}`;
    })
    // A changed line: its sign apart from its text, which most themes write in the colour of the text.
    .replace(/<text x="104.0" y="(\d+)" class="(c-\w+)" textLength="([\d.]+)"([^>]*)>([-+]) {3}([^<]*)/g, (_, y, name, length, end, sign, line) => {
      const code = line.trimStart(), before = (line.length - code.length) * CW, kind = sign === '+' ? 'addedText' : 'removedText';
      return `<text x="104" y="${y}" class="${name}">${sign}</text>`
        + `<text x="${num(137.6 + before)}" y="${y}" class="c-${kind}" textLength="${num(length - 4 * CW - before)}"${end}>${code}`;
    })
    .replace(/c-dim("[^>]*>\s+4\d )/g, 'c-number$1');
  const changed = [...text.matchAll(/y="(\d+)" class="c-(added|removed)Text"/g)].map(([, y, kind]) => back(20, y, 1008, kind));
  const asked = /y="(\d+)"[^>]*>&gt; </.exec(text)?.[1];
  assert(changed.length && asked, 'docs/claude-code.svg: no changed line or no message found');
  return svg('wide', 1048, 838, back(20, asked, 1008, 'message') + changed.join('') + text);
}

const COLUMNS = 44, LEFT = 16, yOf = row => 30 + row * ROW;
// Words on a row: [text, role, bold].
function words(row, all) {
  let x = LEFT, out = '';
  for (const [text, role, bold] of all) {
    const inside = text.trim(), start = x + (text.length - text.trimStart().length) * CW;
    const place = `x="${num(start)}" y="${yOf(row)}" class="${classOf(role, text)}"${bold ? ' font-weight="700"' : ''}`;
    if (inside) out += `<text ${place} textLength="${num(inside.length * CW)}" lengthAdjust="spacingAndGlyphs" xml:space="preserve">${escape(inside)}</text>`;
    x += text.length * CW;
  }
  return out;
}

// The rows that the status line prints with this theme, as words. Always at the same time, so that two builds are the same.
function statusLine(theme, palette) {
  const claude = path.join(home, '.claude'), project = path.join(home, 'acme-api'), clock = path.join(home, 'clock.cjs');
  const now = Date.UTC(2027, 0, 4, 15, 30) / 1000, DAY = 86400;
  fs.mkdirSync(path.join(claude, 'statusline-sessions'), { recursive: true });
  fs.mkdirSync(project, { recursive: true });
  fs.cpSync(path.join(root, 'home/themes'), path.join(claude, 'themes'), { recursive: true });
  fs.writeFileSync(clock, `const now = ${now * 1000};
globalThis.Date = class extends Date { constructor(...all) { super(...(all.length ? all : [now])); } static now() { return now; } };`);
  fs.writeFileSync(path.join(claude, 'settings.json'), JSON.stringify({ theme }));
  fs.writeFileSync(path.join(claude, 'statusline-sessions/quotas.json'), JSON.stringify({
    captured_at: now, rate_limits_captured_at: now, model_scoped_captured_at: now,
    rate_limits: { model_scoped: [{ display_name: 'Fable', used_percentage: 12, resets_at: now + 2 * DAY }] },
  }));
  const { stdout, stderr, status } = spawnSync(process.execPath, ['-r', clock, path.join(root, 'home/statusline/e-cadre.mjs')], {
    encoding: 'utf8',
    // STATUSLINE_REFRESH: it starts nothing in the background.
    env: { ...process.env, COLUMNS: String(COLUMNS + 4), STATUSLINE_REFRESH: '1', TZ: 'UTC' },
    input: JSON.stringify({
      session_id: 'sample', cwd: project, workspace: { current_dir: project, project_dir: project, added_dirs: [] },
      model: { id: 'claude-opus-5-5', display_name: 'Opus 5.5' }, effort: { level: 'high' }, thinking: { enabled: true }, permission_mode: 'auto',
      context_window: { used_percentage: 38, current_usage: { input_tokens: 152000 } },
      prompt_cache: { caching_observed: true, warm: true, expires_at: now + 3000 },
      rate_limits: { five_hour: { used_percentage: 74, resets_at: now + 7300 }, seven_day: { used_percentage: 41, resets_at: now + 3 * DAY } },
    }),
  });
  assert(status === 0 && !stderr, `the status line failed: ${stderr}`);
  const roles = Object.fromEntries(ROLES.map(role => [palette[role], role]));
  return stdout.replace(/\x1b\]8;;[^\x1b]*\x1b\\/g, '').trimEnd().split('\n').map(row => {
    const all = [];
    let role = 'text', bold = false;
    for (const [, codes, text] of row.matchAll(/\x1b\[([\d;]*)m|([^\x1b]+)/g)) {
      const [code, , ...colour] = (codes ?? '').split(';');
      if (text) all.push([text, role, bold]);
      else if (code === '38') role = roles[hex(colour)];
      else if (code === '39') role = 'text';
      else bold = code === '1';
      assert(role, `the status line has a colour that is not in its palette: ${codes}`);
    }
    return all;
  });
}

function narrowSession() {
  const status = statusLine('auto', byDefault.roles), synthwave = ours.find(({ slug }) => slug === 'synthwave');
  assert.deepEqual(statusLine('custom:volchan-synthwave', synthwave.roles), status, 'the status line gives other roles to another theme');
  const width = COLUMNS * CW, under = (row, name) => back(LEFT, yOf(row), width, name);
  const rule = row => `<rect x="${LEFT}" y="${yOf(row) - 5}" width="${num(width)}" height="1" class="c-frame"/>`;
  const removed = (row, n, code) => under(row, 'removed') + words(row, [[` ${n} `, 'number'], ['- ', 'alert'], [code, 'removedText']]);
  const added = (row, n, code) => under(row, 'added') + words(row, [[` ${n} `, 'number'], ['+ ', 'ok'], [code, 'addedText']]);
  return svg('narrow', num(width + 2 * LEFT), yOf(18) + 18, [
    words(0, [['✻ ', 'accent', true], ['Claude Code', 'text', true]]),
    under(1.5, 'message'), under(2.5, 'message'),
    words(1.5, [['> ', 'muted'], ['Refresh the session cookie only when it', 'text']]),
    words(2.5, [['  is close to expiry.', 'text']]),
    words(4, [['● ', 'ok'], ['Update', 'text', true], ['(src/auth/session.ts)', 'muted']]),
    removed(5, 42, 'await refreshSession(ctx);'),
    added(6, 42, 'if (remaining < REFRESH_WINDOW_MS) {'),
    added(7, 43, '  await refreshSession(ctx);'),
    added(8, 44, '}'),
    words(9, [['● ', 'ok'], ['Bash', 'text', true], ['(bun test src/auth)', 'muted']]),
    words(10, [['  ⎿  ', 'dim'], ['24 pass', 'ok'], [' · 0 fail · 312ms', 'dim']]),
    rule(11.5), words(12.25, [['❯', 'muted']]), rule(13),
    ...status.map((row, i) => words(14 + i, row)),
  ].join(''));
}

// ── Pictures ──
// The two colours of each cell of a frame of the intro, null for the ground.
function halvesOf(rows) {
  const halves = [];
  for (const row of rows) {
    let front, behind = null;
    for (const [, codes, char] of row.matchAll(/\x1b\[([\d;]*)m|([^\x1b])/gu)) {
      if (char === ' ') halves.push(behind, behind);
      else if (char === '▄') halves.push(behind, front);
      else if (char) halves.push(front, behind);
      else if (codes.startsWith('38;')) front = hex(codes.split(';').slice(2));
      else behind = codes.startsWith('48;') ? hex(codes.split(';').slice(2)) : null;
    }
  }
  return halves;
}
// The intro fades to the background it was drawn for. The same frames on both backgrounds give the new colour of each one.
function onGround(picture, name, ground) {
  const from = groundOf(picture), colours = new Map([[from, ground]]);
  if (from === ground) return picture;
  const [before, after] = [from, ground].map(colour => look({ ground: rgb(colour) }));
  const frames = [...Array.from({ length: END }, (_, f) => [f, 0]), ...Array.from({ length: LOOP }, (_, k) => [END, k])];
  for (const frame of frames) {
    const next = halvesOf(after(...frame));
    halvesOf(before(...frame)).forEach((colour, i) => {
      if (!colour) return;
      assert(next[i] && (colours.get(colour) ?? next[i]) === next[i], `${name}: ${colour} would become two colours`);
      colours.set(colour, next[i]);
    });
  }
  return picture.replace(/#[0-9a-f]{6}/g, colour => {
    assert(colours.has(colour), `${name}: ${colour} is not a colour of setup/intro.mjs`);
    return colours.get(colour);
  });
}
// Its last image, which is under the animation.
function stillOf(picture, name) {
  const still = picture.replace(/<style>.*?<\/style>/s, '').replace(/<g class="l .*<\/g>/s, '');
  assert(!/class=|<style/.test(still) && still.length < picture.length / 2, `${name}: the animation is still there`);
  return still;
}

const template = read('site/template.html');
const [, light, dark] = /--page: light-dark\((#\w{6}), (#\w{6})\)/.exec(template);
const pictures = Object.fromEntries(['installer-progress', 'installer-update'].map(name => [`${name}.svg`, read(`docs/${name}.svg`)]));
for (const [name, ground] of [['installer-intro', dark], ['installer-intro-light', light]]) {
  const picture = onGround(read(`docs/${name}.svg`), name, ground);
  Object.assign(pictures, { [`${name}.svg`]: picture, [`${name}-still.svg`]: stillOf(picture, name) });
}

// ── The page ──
const numbers = {
  skills: countOf('skills'), themes: countOf('themes'), plugins: plugins.length, sources: new Set(plugins.map(marketplaceOf)).size,
  allThemes: themes.length,
};
assert.equal(numbers.themes, ours.length);
const parts = {
  THEME_STYLES: themeStyles, DARK_THEMES: choices('dark'), LIGHT_THEMES: choices('light'),
  WIDE_SESSION: wideSession(), NARROW_SESSION: narrowSession(),
};
const page = template.replace(/{{(\w+)}}/g, (_, name) => {
  const part = parts[name] ?? numbers[name];
  assert(part, `site/template.html: nothing for ${name}`);
  return part;
});
assert.equal(page.match(/<dd><code>[\w-]+<\/code>/g).length, numbers.skills, 'site/template.html does not name every skill');

fs.mkdirSync(path.join(to, 'img'), { recursive: true });
for (const [name, picture] of Object.entries(pictures)) fs.writeFileSync(path.join(to, 'img', name), picture);
fs.copyFileSync(path.join(here, 'share.png'), path.join(to, 'share.png'));
fs.writeFileSync(path.join(to, 'index.html'), page);
console.log(`${to}: ${Object.entries(numbers).map(([name, n]) => `${n} ${name}`).join(', ')}`);
