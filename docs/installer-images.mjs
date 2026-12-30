// Draws the three pictures of the installer in README.md, dark and light, from the code of the installer: node docs/installer-images.mjs
// With --check it writes nothing, and fails when a picture or a number of README.md is not what that code gives.
// Sample data only: the clock and what `claude` prints are made up. Nothing is installed, and the only program started is this one, again.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

// The colours of docs/claude-code.svg and docs/claude-code-light.svg, also for the 16 of a terminal.
const TONES = {
  dark: {
    suffix: '', ground: '#0d1117', text: '#e7e9ef',
    ansi: { 31: '#ff7675', 32: '#00b894', 33: '#fdcb6e', 34: '#74b9ff', 35: '#a29bfe', 36: '#81ecec', 37: '#a9aebb', 90: '#868c9b' },
  },
  light: {
    suffix: '-light', ground: '#ffffff', text: '#1c1530',
    ansi: { 31: '#cf222e', 32: '#116329', 33: '#7d4e00', 34: '#0550ae', 35: '#6639ba', 36: '#1b7c83', 37: '#57606a', 90: '#656d76' },
  },
};
// The installer keeps the colours of one terminal for as long as it runs: one process for each tone.
const check = process.argv.includes('--check');
if ([undefined, '--check'].includes(process.argv[2])) {
  const run = tone => spawnSync(process.execPath, [fileURLToPath(import.meta.url), tone, ...process.argv.slice(2)], { stdio: 'inherit' }).status;
  process.exit(Object.keys(TONES).map(run).every(status => status === 0) ? 0 : 1);
}
const { suffix, ground: GROUND, text: TEXT, ansi: ANSI } = TONES[process.argv[2]];
// The same pictures on any machine: those of macOS, without what this one adds, such as herdr.
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'volchan-images-'));
Object.assign(process.env, { HOME: home, USERPROFILE: home, TERM: 'xterm-256color' });
for (const name of ['CI', 'NO_COLOR', 'CLAUDE_CONFIG_DIR']) delete process.env[name];
Object.defineProperty(process, 'platform', { value: 'darwin' });
process.on('exit', () => fs.rmSync(home, { recursive: true, force: true }));

const { END, look, LOOP, ROWS, W } = await import('../setup/intro.mjs');
const { fileNames } = await import('../setup/files.mjs');
const { marketplaceOf, plugins } = await import('../setup/merge.mjs');
const { callable, skillNames } = await import('../setup/plannotator.mjs');
const { marketplaces } = JSON.parse(fs.readFileSync(path.join(here, '../setup/settings.json'), 'utf8'));
// As COUNTS in setup/install.mjs.
const count = kind => fileNames().filter(name => name.startsWith(`${kind}/`)).length;
const counts = { skills: count('skills'), commands: count('commands'), plugins: plugins.length };

const CW = 8.4, CH = 18, PAD = 16;
const hex = values => `#${values.map(v => Number(v).toString(16).padStart(2, '0')).join('')}`;

// A row of a terminal, with its escape codes, as cells { char, fg, bg, bold }.
function cellsOf(row) {
  const cells = [], pen = { fg: TEXT, bg: null, bold: false };
  for (const [, codes, char] of row.matchAll(/\x1b\[([\d;?]*)[A-Za-z]|([^\x1b])/gu)) {
    if (char) { cells.push({ char, ...pen }); continue; }
    const all = codes.split(';').map(Number);
    for (let i = 0; i < all.length; i++) {
      const n = all[i];
      if (n === 38 || n === 48) {
        if (all[i + 1] !== 2) throw new Error(`a colour of 256: ${codes}`);
        pen[n === 38 ? 'fg' : 'bg'] = hex(all.slice(i + 2, i + 5));
        i += 4;
      } else if (n === 0) Object.assign(pen, { fg: TEXT, bg: null, bold: false });
      else if (n === 1) pen.bold = true;
      else if (n === 22) pen.bold = false;
      else if (n === 39) pen.fg = TEXT;
      else if (n === 49) pen.bg = null;
      else if (ANSI[n]) pen.fg = ANSI[n];
    }
  }
  return cells;
}

// What fonts draw with gaps from one row to the next is drawn here. [x, y, w, h] in parts of a cell.
const BLOCKS = { '█': [0, 0.1, 1, 0.8], '▁': [0, 0.78, 1, 0.12] };
const [MX, MY] = [CW / 2, CH / 2], R = 4;
const LINES = {
  '─': `M0 ${MY}H${CW}`, '━': `M0 ${MY}H${CW}`, '│': `M${MX} 0V${CH}`,
  '╭': `M${CW} ${MY}H${MX + R}Q${MX} ${MY} ${MX} ${MY + R}V${CH}`, '╮': `M0 ${MY}H${MX - R}Q${MX} ${MY} ${MX} ${MY + R}V${CH}`,
  '╰': `M${MX} 0V${MY - R}Q${MX} ${MY} ${MX + R} ${MY}H${CW}`, '╯': `M${MX} 0V${MY - R}Q${MX} ${MY} ${MX - R} ${MY}H0`,
  '├': `M${MX} 0V${CH}M${MX} ${MY}H${CW}`, '┤': `M${MX} 0V${CH}M0 ${MY}H${MX}`, '┬': `M0 ${MY}H${CW}M${MX} ${MY}V${CH}`, '┴': `M0 ${MY}H${CW}M${MX} 0V${MY}`,
};
const num = n => Number(n.toFixed(2));
const escape = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Neighbours that look the same become one element. key(cell): what they share, or nothing for a cell without one.
function runs(cells, key) {
  const all = [];
  cells.forEach((cell, at) => {
    const k = key(cell), last = all[all.length - 1];
    if (!k) return;
    if (last?.key === k && last.at + last.cells.length === at) last.cells.push(cell);
    else all.push({ key: k, at, cells: [cell] });
  });
  return all;
}
const rect = (x, y, w, h, fill) => `<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" fill="${fill}" shape-rendering="crispEdges"/>`;

// A screen as colours of half cells, two rows of them for each row, and what is written over them: a sign for each cell that has one.
function picture(rows, columns) {
  const pixels = Array(2 * rows.length * columns).fill(GROUND), signs = Array(rows.length * columns).fill();
  rows.forEach((row, r) => cellsOf(row).forEach(({ char, fg, bg, bold }, c) => {
    const back = bg ?? GROUND;
    pixels[2 * r * columns + c] = char === '▀' ? fg : back;
    pixels[(2 * r + 1) * columns + c] = char === '▄' ? fg : back;
    if (!'▀▄ '.includes(char)) signs[r * columns + c] = { char, fg, bold };
  }));
  return { columns, pixels, signs };
}

// The elements that draw the half cells in `painted`, and the signs on them or in `written`. Half cells next to each other with one
// colour become one rectangle, also over half cells that already have it: the fewer, the smaller the file.
function shapes({ columns, pixels, signs }, painted, written = new Set()) {
  const cellOf = at => Math.floor(at / columns / 2) * columns + (at % columns);
  const signed = new Set(written);
  painted.forEach(at => signed.add(cellOf(at)));
  const open = new Map(), paths = new Map();
  for (let y = 0; y < pixels.length / columns; y++) for (let x = 0; x < columns; x++) {
    const start = y * columns + x, colour = pixels[start];
    if (!painted.has(start)) continue;
    let end = x + 1;
    for (let next = end; next < columns; next++) {
      const at = y * columns + next;
      if (pixels[at] !== colour || (signs[cellOf(at)] && !signed.has(cellOf(at)))) break;
      if (painted.has(at)) end = next + 1;
    }
    const key = `${x} ${end - x} ${colour}`, above = open.get(key);
    if (above?.y + above?.h === y) above.h++;
    else {
      const one = { x, y, w: end - x, h: 1 };
      open.set(key, one);
      paths.set(colour, [...(paths.get(colour) ?? []), one]);
    }
    x = end - 1;
  }
  const back = [...paths].map(([colour, all]) => `<path fill="${colour}" d="${all.map(({ x, y, w, h }) => `M${x} ${y}h${w}v${h}h-${w}z`).join('')}"/>`);
  const out = back.length ? [`<g transform="translate(${PAD} ${PAD}) scale(${CW} ${MY})" shape-rendering="crispEdges">${back.join('')}</g>`] : [];
  for (let r = 0; r < signs.length / columns; r++) {
    const cells = signs.slice(r * columns, (r + 1) * columns).map((sign, c) => (signed.has(r * columns + c) ? sign : undefined));
    const y = PAD + r * CH, x = at => PAD + at * CW;
    out.push(
      ...runs(cells, c => c && BLOCKS[c.char] && `${c.char}${c.fg}`).map(({ at, cells: [{ char, fg }, ...more] }) => {
        const [left, top, w, h] = BLOCKS[char];
        return rect(x(at + left), y + top * CH, (more.length + w) * CW, h * CH, fg);
      }),
      ...cells.flatMap((c, at) => (c && LINES[c.char] ? [`<path transform="translate(${num(x(at))} ${y})" d="${LINES[c.char]}" fill="none" stroke="${c.fg}" stroke-width="${c.char === '━' ? 2.5 : 1.2}"/>`] : [])),
      // A sign that is not ASCII stands alone: another font for it must not move the rest.
      ...runs(cells, c => c && !BLOCKS[c.char] && !LINES[c.char] && (/[ -~]/.test(c.char) ? `${c.fg}${c.bold}` : `${c.char}${c.fg}`)).map(({ at, cells: all }) =>
        `<text x="${num(x(at))}" y="${y + 13}" fill="${all[0].fg}"${all[0].bold ? ' font-weight="700"' : ''} textLength="${num(all.length * CW)}" lengthAdjust="spacingAndGlyphs">${escape(all.map(c => c.char).join(''))}</text>`),
    );
  }
  return out.join('');
}

const every = ({ pixels }) => new Set(pixels.keys());
// A whole screen. The ground is already there.
const whole = screen => shapes(screen, new Set([...every(screen)].filter(at => screen.pixels[at] !== GROUND)), new Set(screen.signs.keys()));
const signKey = sign => (sign ? `${sign.char}${sign.fg}${sign.bold}` : '');
// What makes `screen` out of `before`.
function change(before, screen) {
  const { columns } = screen, written = new Set();
  const painted = new Set([...every(screen)].filter(at => screen.pixels[at] !== before.pixels[at]));
  for (let cell = 0; cell < screen.signs.length; cell++) {
    if (signKey(screen.signs[cell]) === signKey(before.signs[cell])) continue;
    written.add(cell);
    // The old sign goes under its colours.
    const top = cell + Math.floor(cell / columns) * columns;
    painted.add(top).add(top + columns);
  }
  return shapes(screen, painted, written);
}

const stale = [];
function svg(file, columns, rows, title, body) {
  const width = num(columns * CW + 2 * PAD), height = rows * CH + 2 * PAD;
  const name = `${file}${suffix}.svg`, target = path.join(here, name), drawn = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="'JetBrains Mono','Cascadia Mono',Menlo,Consolas,monospace" font-size="14"><title>${title}</title><rect width="100%" height="100%" rx="10" fill="${GROUND}"/>${body}</svg>\n`;
  if (!check) fs.writeFileSync(target, drawn);
  else if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== drawn) stale.push(`docs/${name}`);
}
const still = (file, rows, columns, title) => svg(file, columns, rows.length, title, whole(picture(rows, columns)));

// The opening picture: its opening once, then the loop of the laptop without end. In CSS, which an <img> runs. Under it all, and alone
// without animations or for a person who wants none: its last image, with the agent at work.
const RATE = 30, TICK = 0.1, REST = 40;
function animation(file, paint, title) {
  const at = (f, k) => picture(paint(f, k), W), seconds = n => `${num(n)}s`;
  const rest = at(END, REST);
  // The loop: the half cells that move, all of them in each of its images. Images that are alike become one.
  const steps = Array.from({ length: LOOP }, (_, k) => at(END, k));
  if (steps.some(s => s.signs.some((sign, i) => signKey(sign) !== signKey(rest.signs[i])))) throw new Error('a sign moves in the loop');
  const moving = new Set([...every(rest)].filter(i => steps.some(s => s.pixels[i] !== rest.pixels[i])));
  const loop = runs(steps.map(s => shapes(s, moving)), body => body);
  const lengths = [...new Set(loop.map(({ cells }) => cells.length))].sort((a, b) => a - b);
  // The opening: each image is what differs from the one before, and stays.
  let before = at(0, 0);
  const opening = [shapes(before, every(before), new Set(before.signs.keys()))];
  for (let f = 1; f < END; f++) {
    const now = at(f, 0), body = change(before, now);
    if (body) opening.push(`<g class="d" style="animation-duration:${seconds(f / RATE)}">${body}</g>`);
    before = now;
  }
  const style = [
    `.o{visibility:hidden;animation:o ${seconds(END / RATE)} step-end}@keyframes o{0%{visibility:visible}}`,
    // Hidden until its time, by an animation that ends then. Not shown by one that starts then and stays (delay, `forwards`): Chrome works out
    // its end as (delay + duration) - delay, which can round to just under the duration, and `step-end` then never gets there.
    '.d{animation:d step-end}@keyframes d{0%{opacity:0}}',
    `.l{opacity:0;animation:${seconds(LOOP * TICK)} step-end infinite}`,
    // A little longer than its time, so that the image under them never shows between two.
    ...lengths.map(n => `.n${n}{animation-name:n${n}}@keyframes n${n}{0%{opacity:1}${num((100 * n) / LOOP + 0.05)}%{opacity:0}}`),
    '@media (prefers-reduced-motion:reduce){.o,.d,.l{animation:none}}',
  ].join('');
  svg(file, W, ROWS, title, [
    `<style>${style}</style>`, whole(rest),
    ...loop.map(({ key, at: k, cells }) => `<g class="l n${cells.length}" opacity="0" style="animation-delay:${seconds(END / RATE + k * TICK)}">${key}</g>`),
    `<g class="o" visibility="hidden">${opening.join('')}</g>`,
  ].join(''));
}

const rgb = [1, 3, 5].map(i => parseInt(GROUND.slice(i, i + 2), 16));
animation('installer-intro', look({ ground: rgb, few: false, counts }), 'The opening picture of the installer');

// The install, part of the way through the plugins: the window of the installer, on a terminal that is only here.
const COLUMNS = 120, LINES_HIGH = 30, screen = [];
let clock = 0, tick;
Date.now = () => clock;
globalThis.setInterval = draw => { tick = draw; };
Object.assign(process.stdin, { isTTY: true, setRawMode() {}, setEncoding() {}, resume() {}, pause() {} });
Object.assign(process.stdout, { isTTY: true, columns: COLUMNS, rows: LINES_HIGH, getColorDepth: () => 24 });
process.stdout.write = text => {
  const [, ...parts] = String(text).split(/\x1b\[(\d+);1H/);
  for (let i = 0; i < parts.length; i += 2) screen[parts[i] - 1] = parts[i + 1];
  return true;
};

const stage = await import('../setup/stage.mjs');
const { follow } = await import('../setup/report.mjs');
const { liveLog } = await import('../setup/live.mjs');
stage.useTerminal({ both: true });
// Whatever the language of this machine.
const { speak, t } = await import('../setup/texts.mjs');
speak('en');
// The answer of a terminal with this background: from it, the installer chooses its colours.
const asked = stage.askGround();
process.stdin.emit('data', `\x1b]11;rgb:${rgb.map(v => v.toString(16).padStart(2, '0')).join('/')}\x07\x1b[?62c`);
await asked;
await stage.openStage(counts, { again: true });

const live = liveLog(), progress = follow({ sources: marketplaces, todo: plugins, updates: [] }, true, live);
// One command of the install, with what `claude` prints. Without `seconds` it still runs.
function step(name, args, said, done, seconds) {
  live.begin(['claude', 'plugin', ...args].join(' '));
  progress.begin(name);
  live.print('stdout', said);
  if (seconds === undefined) return;
  clock += seconds * 1000;
  live.print('stdout', `${done}\n`);
  live.end(false);
  progress.end(name);
}
for (const [name, source] of Object.entries(marketplaces)) step(name, ['marketplace', 'add', source], 'Adding marketplace…', `✔ Successfully added marketplace: ${name} (declared in user settings)`, 6);
const AT = 16;
for (const [i, name] of plugins.slice(0, AT + 1).entries()) {
  if (!marketplaces[marketplaceOf(name)]) throw new Error(`no source for ${name}`);
  step(name, ['install', name, '--scope', 'user'], `Installing plugin "${name}"...`, `✔ Successfully installed plugin: ${name} (scope: user)`, i < AT ? 4 : undefined);
}
clock += 2000;
tick();
const shot = () => Array.from({ length: process.stdout.rows }, (_, r) => screen[r] ?? '');
still('installer-progress', shot(), COLUMNS, 'The installer while it installs the plugins');

// What an update shows before it writes, in a low window: without the opening picture.
stage.closeStage();
screen.length = 0;
Object.assign(process.stdout, { columns: 100, rows: 24 });
await stage.openStage(counts, { again: true, still: true });
const { aboutChanges, askChanges, changesOf } = await import('../setup/menu.mjs');
// A made-up update: what a run finds in a config that the version before installed, where the person changed two things.
const ready = {
  updating: true, differ: new Map([['skills/github-steering/SKILL.md', 'yours']]),
  settings: { added: [], updated: ['statusLine'], gone: [], removed: ['a', 'b'], rules: {}, differ: ['theme'], keys: [], changed: true },
  wanted: { todo: plugins.slice(-1), updates: plugins.slice(0, 1), moves: [], waiting: [] },
};
const actions = [['add', 'skills/tech-debt-audit/SKILL.md'], ['add', 'hooks/close-stdin.mjs'], ['update', 'rules/volchan-code.md'], ['update', 'hooks/quota-check.mjs']].map(([verb, f]) => ({ verb, f }));
askChanges({ title: t('updateOf', '~/.claude'), facts: room => changesOf(ready, { actions, from: '0.8.0', to: '0.9.0' }, room), foot: aboutChanges(ready), goes: t('update') });
const rows = shot();
while (!rows.at(-1).replace(/\x1b\[[\d;?]*[A-Za-z]/g, '').trim()) rows.pop();
still('installer-update', rows, 100, 'The installer before an update');

// Each number README.md gives about what this setup holds, in its text and alt texts. A wording that matches nothing fails too,
// unless the number is 0: it would no longer be checked.
function wrongNumbers() {
  const readme = fs.readFileSync(path.join(here, '../README.md'), 'utf8');
  const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
  // files.mjs asks for the system at each call: what Linux does not get.
  Object.defineProperty(process, 'platform', { value: 'linux' });
  const fewer = counts.skills - count('skills');
  return [
    [/(\d+)\s+skills\b/g, counts.skills],
    [/(\d+)\s+commands\b/g, counts.commands],
    [/(\d+)\s+plugins\b/g, counts.plugins],
    [/(\d+)\s+of\s+\d+\s+plugins\b/g, AT],
    [/all\s+(\d+)\s+sources\b/g, Object.keys(marketplaces).length],
    [/there\s+is\s+(\w+)\s+\[skill\]\(#contents\)\s+fewer/g, fewer],
    [/(\w+)\s+skills\s+of\s+plannotator\b/g, skillNames.length],
    [/Claude\s+can\s+start\s+(\w+)\s+by\s+itself/g, callable.length],
  ].flatMap(([pattern, real]) => {
    const found = [...readme.matchAll(pattern)];
    if (!found.length && !real) return [];
    if (!found.length) return [`README.md: nothing matches ${pattern.source}: update the patterns in docs/installer-images.mjs`];
    return found.filter(([, n]) => (/^\d+$/.test(n) ? Number(n) : words.indexOf(n.toLowerCase())) !== real)
      .map(([text]) => `README.md says "${text.replace(/\s+/g, ' ')}" where the number is ${real}: edit README.md`);
  });
}

if (!check) process.stderr.write(`docs/installer-{intro,progress,update}${suffix}.svg: ${Object.entries(counts).filter(([, n]) => n).map(([kind, n]) => `${n} ${kind}`).join(', ')}\n`);
else {
  const wrong = stale.length ? [`out of date: ${stale.join(', ')}. Run: node docs/installer-images.mjs`] : [];
  // Once, not for each tone.
  if (!suffix) wrong.push(...new Set(wrongNumbers()));
  if (wrong.length) {
    // At once: with the platform of macOS, Node on Windows can end before a pipe has the text.
    fs.writeSync(2, `${wrong.join('\n')}\n`);
    process.exit(1);
  }
}
process.exit(0);
