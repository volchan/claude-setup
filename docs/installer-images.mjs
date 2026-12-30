// Draws the two pictures of the installer in README.md, from the code of the installer: node docs/installer-images.mjs
// Sample data only: the clock and what `claude` prints are made up. Nothing is installed and no program is started.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// The same pictures on any machine: those of macOS, without what this one adds, such as herdr.
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'volchan-images-'));
Object.assign(process.env, { HOME: home, USERPROFILE: home, TERM: 'xterm-256color' });
for (const name of ['CI', 'NO_COLOR', 'CLAUDE_CONFIG_DIR']) delete process.env[name];
Object.defineProperty(process, 'platform', { value: 'darwin' });
process.on('exit', () => fs.rmSync(home, { recursive: true, force: true }));

const { END, look, ROWS, W } = await import('../setup/intro.mjs');
const { fileNames } = await import('../setup/files.mjs');
const { marketplaceOf, plugins } = await import('../setup/merge.mjs');
const { marketplaces } = JSON.parse(fs.readFileSync(path.join(here, '../setup/settings.json'), 'utf8'));
// As COUNTS in setup/install.mjs.
const count = kind => fileNames().filter(name => name.startsWith(`${kind}/`)).length;
const counts = { skills: count('skills'), commands: count('commands'), plugins: plugins.length };

// The colours of docs/claude-code.svg, also for the 16 of a terminal.
const GROUND = '#161b29', TEXT = '#e7e9ef';
const ANSI = { 31: '#ff7675', 32: '#00b894', 33: '#fdcb6e', 34: '#74b9ff', 35: '#a29bfe', 36: '#81ecec', 37: '#a9aebb', 90: '#868c9b' };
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
const BLOCKS = { '▀': [0, 0, 1, 0.5], '▄': [0, 0.5, 1, 0.5], '█': [0, 0.1, 1, 0.8], '▁': [0, 0.78, 1, 0.12] };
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

function svg(file, rows, columns, title) {
  const width = num(columns * CW + 2 * PAD), height = rows.length * CH + 2 * PAD;
  const body = rows.flatMap((row, r) => {
    const cells = cellsOf(row), y = PAD + r * CH, x = at => PAD + at * CW;
    return [
      ...runs(cells, c => c.bg).map(({ key, at, cells: all }) => rect(x(at), y, all.length * CW, CH, key)),
      ...runs(cells, c => BLOCKS[c.char] && `${c.char}${c.fg}`).map(({ at, cells: [{ char, fg }, ...more] }) => {
        const [left, top, w, h] = BLOCKS[char];
        return rect(x(at + left), y + top * CH, (more.length + w) * CW, h * CH, fg);
      }),
      ...cells.flatMap(({ char, fg }, at) => (LINES[char] ? [`<path transform="translate(${num(x(at))} ${y})" d="${LINES[char]}" fill="none" stroke="${fg}" stroke-width="${char === '━' ? 2.5 : 1.2}"/>`] : [])),
      // A sign that is not ASCII stands alone: another font for it must not move the rest.
      ...runs(cells, c => !BLOCKS[c.char] && !LINES[c.char] && c.char !== ' ' && (/[ -~]/.test(c.char) ? `${c.fg}${c.bold}` : `${c.char}${c.fg}`)).map(({ at, cells: all }) =>
        `<text x="${num(x(at))}" y="${y + 13}" fill="${all[0].fg}"${all[0].bold ? ' font-weight="700"' : ''} textLength="${num(all.length * CW)}" lengthAdjust="spacingAndGlyphs">${escape(all.map(c => c.char).join(''))}</text>`),
    ];
  });
  fs.writeFileSync(path.join(here, file), `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="'JetBrains Mono','Cascadia Mono',Menlo,Consolas,monospace" font-size="14"><title>${title}</title><rect width="100%" height="100%" rx="10" fill="${GROUND}"/>${body.join('')}</svg>\n`);
}

// The last image of the opening picture, with the agent at work on the laptop.
const rgb = [1, 3, 5].map(i => parseInt(GROUND.slice(i, i + 2), 16));
svg('installer-intro.svg', look({ ground: rgb, few: false, counts })(END, 40), W, 'The opening picture of the installer');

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
(await import('../setup/texts.mjs')).speak('en');
// The answers of a terminal with a dark background.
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
svg('installer-progress.svg', Array.from({ length: LINES_HIGH }, (_, r) => screen[r] ?? ''), COLUMNS, 'The installer while it installs the plugins');
process.stderr.write(`docs/installer-intro.svg, docs/installer-progress.svg: ${counts.plugins} plugins, ${counts.skills} skills, ${counts.commands} commands\n`);
process.exit(0);
