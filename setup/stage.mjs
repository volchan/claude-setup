// The terminal of the installer: its colours, its keys, and the window of a first install, with the picture and one step at a time
// under it. Without that window, `up` is false and all is normal text.
import { setTimeout as sleep } from 'node:timers/promises';
import { stripVTControlCharacters } from 'node:util';
import { END, isLight, look, LOOP, rgb, ROWS, W } from './intro.mjs';
import { t } from './texts.mjs';

const input = process.stdin, { env } = process;
// The columns of a step, and the rows of what the commands print.
export const WIDE = 76, LOG = 6;
const LEFT = '  ';
// Where the texts go. The answers can come from a terminal while the output goes to a file: then the questions still show.
let out = process.stderr;
// Without colour nor keys: one line after the other.
export let plain = true;
let depth = 1, ground, tone = 2;
// Whether the terminal has colours, if only its own 16.
export let coloured = false;
// both: the input and the output are a terminal, for bash. Windows can hide it from Node.js.
export function useTerminal({ both, asLines }) {
  if (!both) return;
  out = process.stdout;
  // TERM=linux is the console of Linux, which has 16 colours.
  plain = asLines || !(out.isTTY && input.isTTY) || ['dumb', 'linux'].includes(env.TERM) || !!env.CI || out.columns < W || out.rows < 24;
  const bits = plain || env.NO_COLOR ? 1 : out.getColorDepth(env);
  if (bits >= 8) depth = bits;
  coloured = bits > 1;
}

// Each ink on a dark background, on a light one, and on one that is not known. In 24 bits, then in 256 colours.
const INKS = {
  pink: ['#ff5cb0', '#b8116a', '#dc4a94', 205, 161, 168], cyan: ['#35d6ff', '#00698c', '#1c8fb5', 45, 24, 31], amber: ['#ffb43a', '#8f5200', '#b3761a', 215, 94, 136],
  green: ['#3dffa2', '#0b7345', '#1c9460', 48, 29, 35], orange: ['#ff7a50', '#b23a12', '#d6552e', 209, 130, 166], quiet: ['#a99fd0', '#625a8c', '#8279ad', 146, 60, 103], violet: ['#6b45b8', '#b7a5e4', '#8b6fce', 61, 146, 98],
  sand: ['#ffe08a', '#a86400', '#c08a30', 222, 130, 136], orchid: ['#b06af0', '#7a2fc4', '#9a5fd8', 135, 92, 98], magenta: ['#d63bb0', '#8d0f70', '#b84a9c', 169, 90, 133],
};
const paint = (all, text, at = tone) => (depth === 1 ? text : `\x1b[38;${depth < 24 ? `5;${all[at + 3]}` : `2;${rgb(all[at]).join(';')}`}m${text}\x1b[39m`);
export const ink = Object.fromEntries(Object.entries(INKS).map(([name, all]) => [name, text => paint(all, text)]));
// A colour that the theme of the terminal decides: 31 red, 32 green, 33 yellow, 36 cyan, 2 dim. 0: only ends those of the text.
export const tint = (code, text) => (!coloured ? stripVTControlCharacters(text) : `${code ? `\x1b[${code}m` : ''}${text}\x1b[${{ 0: 0, 2: 22 }[code] ?? 39}m`);
export const bold = text => (plain ? text : `\x1b[1m${text}\x1b[22m`);
const SIGN = ['sand', 'sand', 'sand', 'amber', 'amber', 'orange', 'orange', 'pink', 'pink', 'pink', 'magenta', 'magenta'];
export const sign = (text = 'VOLCHAN CODE') => bold([...text].map((c, i) => ink[SIGN[Math.floor((i * SIGN.length) / text.length)]](c)).join(''));
// The colours of the name, as a line. On a light background, the middle inks: the dark ones look brown.
export const rule = () => ['sand', 'amber', 'orange', 'pink', 'magenta', 'orchid', 'violet'].map((name, i, { length }) =>
  paint(INKS[name], '━'.repeat(Math.floor(((i + 1) * WIDE) / length) - Math.floor((i * WIDE) / length)), tone === 1 ? 2 : tone)).join('');

// The columns that a text takes: two for the signs of Asian languages and for pictures, none for an accent on its own.
const cells = char => (/\p{M}/u.test(char) ? 0 : /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{1f300}-\u{1faff}]/u.test(char) ? 2 : 1);
export const wide = text => [...stripVTControlCharacters(text)].reduce((n, char) => n + cells(char), 0);
export const fill = (text, to) => text + ' '.repeat(Math.max(0, to - wide(text)));
export const ends = (left, right, to = WIDE) => fill(left, to - wide(right)) + right;
// Cuts a text that holds escape codes: nothing may leave its place in the window.
function clip(text, to) {
  let n = 0;
  return wide(text) <= to ? text : text.replace(/\x1b\[[\d;]*m|[^\x1b]/gu, m => (m[0] === '\x1b' || (n += cells(m)) <= to ? m : ''));
}
export const cut = (text, to) => (wide(text) > to ? `${clip(text, to - 1)}…` : text);
export function wrap(text, width) {
  const all = [''];
  for (const word of text.split(' ')) {
    const last = all[all.length - 1];
    if (last && wide(last) + 1 + wide(word) > width) all.push(word);
    else all[all.length - 1] = last ? `${last} ${word}` : word;
  }
  return all;
}
export function bar(part, size) {
  const full = Math.floor(part * size);
  return ink.pink('━'.repeat(full)) + ink.violet('─'.repeat(size - full));
}

// Normal text. Under the picture, it starts where the picture does.
let indent = 0;
export const say = (...rows) => { for (const row of rows) out.write(`${row ? ' '.repeat(indent) + row : ''}\n`); };
export const write = text => out.write(text);
// Without the window: rows that are drawn again in place while a program runs. They go without `next`.
let below = 0, ticking;
export function showBelow(next) {
  if (plain) return;
  clearInterval(ticking);
  let last;
  const put = () => {
    const rows = next?.() ?? [], text = rows.map(row => `${LEFT}${row}\n`).join('');
    if (text === last) return;
    out.write(`${below ? `\x1b[${below}A` : ''}\r\x1b[J${last = text}`);
    below = rows.length;
  };
  put();
  if (next) ticking = setInterval(put, 200);
}

// The keyboard.
let held = false, onKey, typed = [], heard = '', partial = '', pasting = false;
const NAMES = { A: 'up', B: 'down', C: 'right', D: 'left' };
// Gives the name of each key, or the character. What the terminal answers to a question is not a key, nor is Enter in a pasted text.
function read(data) {
  heard = (heard + data).slice(-400);
  // A key can come in two pieces: the start of one waits for the rest.
  data = partial + data;
  partial = /\x1b(?:[[O][\d;?]*|\][^\x00-\x1f]*\x1b?)?$/.exec(data)?.[0] ?? '';
  data = data.slice(0, data.length - partial.length);
  const answer = /\x1b\]11;rgba?:([\da-f]+)\/([\da-f]+)\/([\da-f]+)/i.exec(heard);
  if (answer && !ground) setGround(answer.slice(1).map(v => Math.round((parseInt(v, 16) * 255) / (16 ** v.length - 1))));
  for (const [all, end, char] of data.normalize('NFC').matchAll(/\x1b\][^\x00-\x1f]*(?:\x07|\x1b\\)|\x1b[[O][\d;?]*([A-Za-z~])|\x1b|([^\x1b])/gu)) {
    // In this mode Ctrl-C is a key like the others. Ctrl-D does the same.
    if (char === '\x03' || char === '\x04') { process.emit('SIGINT'); return; }
    if (end === '~') pasting = all === '\x1b[200~' || (pasting && all !== '\x1b[201~');
    const key = end ? NAMES[end] : char === '\r' || char === '\n' ? !pasting && 'enter' : char === '\x7f' || char === '\b' ? 'delete' : char;
    if (key) typed.push(key);
  }
  while (onKey && typed.length) onKey(typed.shift());
}
// 2004: a pasted text comes with a mark at each end.
function hold() {
  if (held) return;
  held = true;
  input.setRawMode(true);
  input.setEncoding('utf8');
  input.on('data', read);
  input.resume();
  out.write('\x1b[?2004h');
}
function release() {
  if (!held) return;
  held = false;
  input.off('data', read);
  input.pause();
  // The terminal can be gone.
  try { out.write('\x1b[?2004l'); input.setRawMode(false); } catch {}
}
// Asks for the colour of the background. Every terminal answers the second question, so none makes the person wait. An answer that comes
// once the keys are given back would be printed there, and typed in their shell.
export async function askGround() {
  if (ground || depth === 1) return;
  hold();
  out.write('\x1b]11;?\x1b\\\x1b[c');
  for (let i = 0; i < 50 && !/\x1b\[\?[\d;]*c/.test(heard); i++) await sleep(20);
  if (!up) release();
}
// Also when the answer comes late, over a slow line: all is drawn again.
function setGround(found) {
  ground = found;
  tone = isLight(ground) ? 1 : 0;
  if (picture) picture = room();
}
// Gives answer() to each key, until it calls the function it gets: that ends the wait, with a value.
export const keys = answer => new Promise((resolve, reject) => {
  onKey = key => {
    try { answer(key, given => { onKey = undefined; resolve(given); }); draw(); } catch (e) { onKey = undefined; reject(e); }
  };
  while (typed.length && onKey) onKey(typed.shift());
  draw();
});

// The window, from its first row: the picture, then the step. Only the rows that change are written.
// STEP: the rows of the longest step, with the empty one above it.
const STEP = Math.max(18, LOG + 7);
export let up = false;
let picture, page, shown, timer, counts, frame = END, still = false;
const room = () => look({ ground, few: depth < 24, counts });
const tall = () => out.rows >= ROWS + STEP;
const above = () => Math.max(0, Math.min(2, out.rows - ROWS - (tall() ? STEP : 3))), side = () => Math.max(0, (out.columns - W) >> 1);
// next(room): the rows of the step, drawn again each time. room: how many there is place for.
export function show(next) { page = next; }
// What was in the window goes up, as with any long output. numbers: for the picture. again: another run left it there, still.
export async function openStage(numbers, again) {
  if (plain) return;
  await askGround();
  hold();
  up = true; shown = []; typed = []; page = () => []; counts = numbers;
  out.write(`\x1b[?25l${again ? '' : '\n'.repeat(out.rows - 1)}\x1b[H\x1b[J`);
  if (depth > 1 && (tall() || !again)) picture = room();
  out.on('resize', resized);
  process.on('exit', closeStage);
  run();
  if (picture && !again) await opening();
}
// 30 pictures a second in the opening, then the 10 of the laptop.
function run() {
  let n = 0;
  timer = setInterval(() => { try { if (frame < END || n++ % 3 === 0) draw(); } catch (e) { closeStage(); throw e; } }, 33);
}
// A key skips it.
async function opening() {
  const start = Date.now();
  let skipped = false;
  onKey = () => { skipped = true; };
  while ((frame = Math.min(END, Math.floor((Date.now() - start) * 0.03))) < END && !skipped) await sleep(16);
  frame = END;
  draw();
  // The end of a key pressed twice must not answer the first question.
  if (skipped) await sleep(250);
  if (!tall()) {
    if (!skipped) await sleep(900);
    // In a low window the picture goes up as normal text does, once, and stays in the scrollback.
    clearInterval(timer);
    for (let i = above() + ROWS; i > 0; i--) { out.write(`\x1b[${out.rows};1H\n`); await sleep(18); }
    picture = undefined; shown = [];
    run();
  }
  onKey = undefined; typed = [];
}
// The step goes, the picture stays, still, on its last image. What is printed next is normal text under it.
export function closeStage() {
  if (!up) return;
  frame = END; still = true; page = () => [];
  const top = picture ? above() + ROWS : 0;
  try { draw(); } catch {}
  up = false; indent = side(); picture = undefined;
  clearInterval(timer);
  out.off('resize', resized);
  process.off('exit', closeStage);
  out.write(`\x1b[0m\x1b[${top + 1};1H\x1b[J\x1b[?25h`);
  release();
}
// A window that becomes too low for the two loses the picture. It never comes back.
function resized() {
  if (frame === END && !tall()) picture = undefined;
  shown = [];
  out.write('\x1b[2J');
  draw();
}
const head = () => ['', LEFT + ends(sign(), ink.quiet('github.com/volchan/volchan-code')), LEFT + ink.violet('━'.repeat(WIDE))];
function draw() {
  if (!up) return;
  const margin = side(), to = Math.min(out.columns, margin + 2 * LEFT.length + WIDE);
  let rows = ['', LEFT + t('tooSmall')], text = '';
  if (out.columns >= W && out.rows >= 24) {
    const over = picture ? [...Array(above()).fill(''), ...picture(frame, still ? 0 : Math.floor(Date.now() / 100) % LOOP)] : head();
    rows = [...over, '', ...page(out.rows - over.length - 1).map(row => LEFT + row)];
  }
  for (let r = 0; r < out.rows; r++) {
    const row = fill(clip(' '.repeat(margin) + (rows[r] ?? ''), to), to);
    if (row !== shown[r]) text += `\x1b[${r + 1};1H${shown[r] = row}`;
  }
  // 2026: the terminal shows it all at once, if it knows how.
  if (text) out.write(`\x1b[?2026h${text}\x1b[?2026l`);
}
