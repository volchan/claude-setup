// The terminal of the installer: its colours, its keys, and its window, with the picture and one step at a time
// under it. Without that window, `up` is false and all is normal text.
import fs from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { stripVTControlCharacters } from 'node:util';
import { END, isLight, look, LOOP, rgb, ROWS, W } from './intro.mjs';
import { t } from './texts.mjs';

const input = process.stdin, { env } = process;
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
  // A terminal that closed: a write can fail before the signal comes, and after it.
  out.on('error', () => process.emit('SIGHUP'));
  // TERM=linux is the console of Linux, which has 16 colours.
  plain = asLines || !(out.isTTY && input.isTTY) || ['dumb', 'linux'].includes(env.TERM) || !!env.CI || out.columns < W || out.rows < 24;
  const bits = plain || env.NO_COLOR ? 1 : out.getColorDepth(env);
  if (bits >= 8) depth = bits;
  coloured = bits > 1;
}

// Each ink on a dark background, on a light one, and on one that is not known. In 24 bits, then in 256 colours. As words, those of the
// first set have a contrast of 4.5 or more on usual dark backgrounds, those of the second one 7 on light ones. None has that on both.
const INKS = {
  text: [null, '#1c1530', null, null, 234, null], quiet: ['#a99fd0', '#514a68', '#8076a5', 146, 239, 103], pink: ['#ff68b5', '#9b035b', '#dd3a92', 206, 89, 168], cyan: ['#35d6ff', '#01566a', '#0288a5', 81, 18, 31],
  green: ['#3dffa2', '#065b33', '#008f55', 85, 22, 65], red: ['#ff7373', '#a20423', '#db4a4d', 209, 88, 167], amber: ['#ffb43a', '#823a00', '#a97107', 215, 88, 100], sand: ['#ffe08a', '#654b04', '#96791b', 222, 52, 100],
  orange: ['#ff7a50', '#9b1800', '#d55328', 209, 88, 166], magenta: ['#fb60d2', '#920280', '#d53aaf', 206, 90, 169], orchid: ['#b06af0', '#834ed7', '#a15be0', 135, 92, 134], violet: ['#8f6ee0', '#706592', '#8076a5', 104, 60, 103],
  hot: ['#ffd6ee', '#5b2d9c', '#dd3a92', 225, 55, 168], bar: ['#ff68b5', '#c0127c', '#dd3a92', 206, 126, 168],
};
const code = (hex, number) => (depth < 24 ? `5;${number}` : `2;${rgb(hex).join(';')}`), start = name => `\x1b[38;${code(INKS[name][tone], INKS[name][tone + 3])}m`;
const paint = (name, text) => (depth === 1 ? text : `${start(name)}${text}\x1b[39m`), each = make => Object.fromEntries(Object.keys(INKS).map(name => [name, make(name)]));
// line: for lines, bars and what beats. ink: for words. On a background that is not known, words keep the colour of the terminal,
// the only one that is sure to be readable there.
export const line = each(name => text => paint(name, text)), ink = each(name => text => (tone === 2 ? text : paint(name, text)));
export const bold = text => (plain ? text : `\x1b[1m${text}\x1b[22m`);
// The title of a frame, [title] or [sign, text, name], and the row of what runs or is chosen: on a violet of ours, so they read the same everywhere.
const VIOLET = ['#5b2d9c', 55], WHITE = ['#ffffff', 231], SAND = ['#ffe08a', 222];
const onViolet = (...parts) => `\x1b[48;${code(...VIOLET)}m${parts.map(([text, colour]) => `\x1b[38;${code(...colour)}m${text}`).join('')}\x1b[39;49m`;
export const label = (...parts) => (depth === 1 ? bold(parts.join('  ')) : onViolet(...parts.map((text, i) => [` ${i === 1 ? text : bold(text)} `, i === 2 ? SAND : WHITE])));
export function band(text) {
  const bare = stripVTControlCharacters(text);
  return depth === 1 ? `\x1b[1;7m${bare}\x1b[22;27m` : onViolet([bold(bare), WHITE]);
}

// The colours of the terminal, for what programs print. ground, text and the 16 by their number: what the terminal answers.
const mine = {};
const lightness = hex => rgb(hex).map(v => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
function reads(hex, least) {
  if (!hex || !mine.ground) return false;
  const [low, high] = [hex, mine.ground].map(lightness).sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05) >= least;
}
// What starts the colour n of a text, 31 or 91 for red, or nothing where it could not be read: black on a dark background. On a light
// one, many themes have pale ones: ours takes their place. On one that is not known, only a sign has one.
export function hue(n, isSign) {
  const at = n % 10, ours = { 1: 'red', 2: 'green', 3: 'amber', 6: 'cyan' }[at];
  if (!coloured || !at || (tone === 2 && !isSign)) return '';
  if (tone !== 1) return `\x1b[${n}m`;
  if (!ours) return '';
  return reads(mine[at], 7) ? `\x1b[3${at}m` : start(ours);
}
// On a light background, a row has the text of the terminal if it is dark enough, else ours. Every end of a colour goes back to it.
function soak(row) {
  if (tone !== 1 || depth === 1 || !row || reads(mine.text, 10)) return row;
  const base = start('text');
  return `${base}${row.replace(/\x1b\[39(;49)?m/g, (_, both) => (both ? '\x1b[49m' : '') + base)}\x1b[39m`;
}

// The colours of the name, for words or for a line.
const SUNSET = ['sand', 'amber', 'orange', 'pink', 'magenta', 'orchid', 'violet'];
export const sign = (text = 'VOLCHAN CODE') => bold([...text].map((c, i) => ink[SUNSET[Math.floor((i * 7) / 17)]](c)).join(''));
export const rule = () => SUNSET.map((name, i) => line[name]('━'.repeat(Math.floor(((i + 1) * flow()) / 7) - Math.floor((i * flow()) / 7)))).join('');

// How wide a step is: as the window, up to what shows the longest command whole. Even, as the picture is, so that both have the same centre.
// Under PANES columns there is no room for two panes. Prose stays under PROSE.
export const PANES = 110, PROSE = 88;
export const flow = () => (plain ? 76 : Math.min(132, out.columns - 4) & ~1);
const margin = () => (out.columns - flow()) >> 1;
// The columns that a text takes: two for the signs of Asian languages and for pictures, none for an accent on its own.
const cells = char => (/\p{M}/u.test(char) ? 0 : /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{1f300}-\u{1faff}]/u.test(char) ? 2 : 1);
export const wide = text => [...stripVTControlCharacters(text)].reduce((n, char) => n + cells(char), 0);
export const fill = (text, to) => text + ' '.repeat(Math.max(0, to - wide(text)));
export const ends = (left, right, to = flow()) => fill(left, to - wide(right)) + right;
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
// A text without escape codes, in rows of `width` columns at most, cut anywhere.
export function fold(text, width) {
  const all = [''];
  for (const char of text) {
    if (wide(all[all.length - 1] + char) > width) all.push('');
    all[all.length - 1] += char;
  }
  return all;
}
// The sign of what runs, which beats: as two signs, or through three colours.
const beat = () => Math.floor(Date.now() / 100);
export const dot = () => (beat() % 10 < 5 ? '●' : '•');
export const alive = () => (depth === 1 ? dot() : line[['pink', 'pink', 'pink', 'hot', 'hot', 'hot', 'pink', 'magenta', 'magenta'][beat() % 9]]('●'));
// A bar with an equal part for each of `states`: done, runs, waits or failed. Three heights, so that it reads without colour.
export function blocks(states, size) {
  const cells = Array.from({ length: size }, (_, c) => states[Math.floor((c * states.length) / size)]), runs = states.indexOf('runs');
  // What runs always shows, also when there are more items than cells.
  if (runs >= 0 && !cells.includes('runs')) cells[Math.floor((runs * size) / states.length)] = 'runs';
  const paints = { done: () => line.bar('█'), runs: () => line[beat() % 10 < 6 ? 'bar' : 'hot']('▄'), waits: () => line.violet('▁'), failed: () => line.red(bold('×')) };
  return cells.map(state => paints[state]()).join('');
}
// title and foot are in the edges, `right` at the end of the first one. above: rows over the whole width. left: rows of a pane of `side`
// columns and its two margins, so that a band goes from line to line. height: the rows between the two edges.
export function frame({ title, right, above = [], left = [], side = 0, rows, foot, width, height }) {
  const wall = line.orchid('│'), inside = width - 4 - (side && side + 3), fit = (text = '', to) => fill(clip(text, to), to);
  const spaced = text => (wide(text) ? ` ${text} ` : '');
  const edge = (from, text, to, size, last = '') => line.orchid(`${from}─`) + spaced(text) + line.orchid('─'.repeat(Math.max(0, size - 4 - wide(spaced(text) + spaced(last))))) + spaced(last) + line.orchid(`─${to}`);
  return [
    edge('╭', title, '╮', width, right), ...above.map(row => `${wall} ${fit(row, width - 4)} ${wall}`), ...(above.length ? [line.orchid(`├${'─'.repeat(width - 2)}┤`)] : []),
    ...Array.from({ length: height }, (_, i) => `${wall}${side ? fit(left[i], side + 2) + wall : ''} ${fit(rows[i], inside)} ${wall}`),
    side ? line.orchid(`╰${'─'.repeat(side + 2)}`) + edge('┴', cut(foot, width - side - 9), '╯', width - side - 3) : edge('╰', cut(foot, width - 6), '╯', width),
  ];
}

// Normal text. After a first install, it starts where the steps did.
let indent = 0;
export const say = (...rows) => { for (const row of rows) out.write(`${row ? ' '.repeat(indent) + soak(row).replaceAll('\u00a0', ' ') : ''}\n`); };
export const write = text => out.write(text);
// Without the window: rows that are drawn again in place while a program runs. next(room, width) as for show(). They go without it.
let below = [], ticking;
export function showBelow(next) {
  if (plain) return;
  clearInterval(ticking);
  const put = () => {
    const rows = next?.(Math.min(18, out.rows - 4), flow()).map(row => LEFT + soak(row)) ?? [];
    if (rows.join() === below.join()) return;
    // A window that became narrower has folded them.
    const back = below.reduce((n, row) => n + Math.ceil(wide(row) / out.columns), 0);
    out.write(`\x1b[?2026h${back ? `\x1b[${back}A` : ''}\r\x1b[J${rows.map(row => `${row}\n`).join('')}\x1b[?2026l`);
    below = rows;
  };
  put();
  if (next) ticking = setInterval(put, 200);
}

// The keyboard.
let held = false, asked = 0, answered = false, onKey, typed = [], heard = '', partial = '', pasting = false;
const NAMES = { A: 'up', B: 'down', C: 'right', D: 'left' };
// What the terminal answers: its background, its text and some of its 16 colours. Every terminal answers the last question.
function listen(data) {
  heard = (heard + data).slice(-600);
  for (const [, what, ...parts] of heard.matchAll(/\x1b\](10|11|4;\d+);rgba?:([\da-f]+)\/([\da-f]+)\/([\da-f]+)/gi)) {
    const colour = parts.map(v => Math.round((parseInt(v, 16) * 255) / (16 ** v.length - 1)));
    mine[{ 10: 'text', 11: 'ground' }[what] ?? what.slice(2)] = `#${colour.map(v => v.toString(16).padStart(2, '0')).join('')}`;
    if (what === '11' && !ground) setGround(colour);
  }
  answered ||= /\x1b\[\?[\d;]*c/.test(heard);
}
// Gives the name of each key, or the character. What the terminal answers to a question is not a key, nor is Enter in a pasted text.
function read(data) {
  listen(data);
  // A key can come in two pieces: the start of one waits for the rest.
  data = partial + data;
  partial = /\x1b(?:[[O][\d;?]*|\][^\x00-\x1f]*\x1b?)?$/.exec(data)?.[0] ?? '';
  data = data.slice(0, data.length - partial.length);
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
  process.on('exit', closeStage);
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
  if (asked && !answered) try { drain(); } catch {}
  // The terminal can be gone.
  try { out.write('\x1b[?2004l'); input.setRawMode(false); } catch {}
}
// An answer that is still on its way would be typed in the shell: it is waited for, until two seconds after the question. Windows has no
// such file.
function drain() {
  const tty = fs.openSync('/dev/tty', fs.constants.O_RDONLY | fs.constants.O_NONBLOCK), data = Buffer.alloc(4096);
  while (!answered && Date.now() < asked + 2000) {
    try { listen(data.toString('latin1', 0, fs.readSync(tty, data))); } catch { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20); }
  }
}
// Asks the terminal for its colours, and waits a second at most. The keys stay ours after it, until closeStage(): a late answer is no key.
export async function askGround() {
  if (asked || depth === 1) return;
  asked = Date.now();
  hold();
  out.write(`\x1b]11;?\x1b\\\x1b]10;?\x1b\\${[1, 2, 3, 6].map(n => `\x1b]4;${n};?\x1b\\`).join('')}\x1b[c`);
  for (let i = 0; i < 50 && !answered; i++) await sleep(20);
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
// STEP: the rows of a question, with the empty ones around it. ROOM: those of the longest step.
const STEP = 18, ROOM = 28;
export let up = false;
let picture, page, shown, timer, counts, image = END, still = false;
const room = () => look({ ground, few: depth < 24, counts });
const tall = () => out.rows >= ROWS + STEP;
const above = () => Math.max(0, Math.min(2, out.rows - ROWS - (tall() ? STEP : 3))), side = () => Math.max(0, (out.columns - W) >> 1);
// next(room, width): the rows of the step, drawn again each time. room: how many there is place for.
export function show(next) { page = next; }
// What was in the window goes up, as with any long output. numbers: for the picture. still: without the opening. again: another run left
// the picture there.
export async function openStage(numbers, { again, still: noOpening = again } = {}) {
  if (plain || up) return;
  await askGround();
  hold();
  up = true; shown = []; typed = []; page = () => []; counts = numbers;
  out.write(`\x1b[?25l${again ? '' : '\n'.repeat(out.rows - 1)}\x1b[H\x1b[J`);
  if (depth > 1 && (tall() || !noOpening)) picture = room();
  out.on('resize', resized);
  run();
  if (picture && !noOpening) await opening();
}
// 30 pictures a second in the opening, then the 10 of the laptop.
function run() {
  let n = 0;
  timer = setInterval(() => { try { if (image < END || n++ % 3 === 0) draw(); } catch (e) { closeStage(); throw e; } }, 33);
}
// A key skips it.
async function opening() {
  const start = Date.now();
  let skipped = false;
  onKey = () => { skipped = true; };
  while ((image = Math.min(END, Math.floor((Date.now() - start) * 0.03))) < END && !skipped) await sleep(16);
  image = END;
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
  if (!up) { release(); return; }
  image = END; still = true; page = () => [];
  const top = picture ? above() + ROWS : 0;
  try { draw(); } catch {}
  up = false; indent = margin() - LEFT.length; picture = undefined;
  clearInterval(timer);
  out.off('resize', resized);
  out.write(`\x1b[0m\x1b[${top + 1};1H\x1b[J\x1b[?25h`);
  release();
}
// A window that becomes too low for the two loses the picture. It never comes back.
function resized() {
  if (image === END && !tall()) picture = undefined;
  shown = [];
  out.write('\x1b[2J');
  draw();
}
const head = () => ['', ends(sign(), ink.quiet('github.com/volchan/volchan-code')), line.violet('━'.repeat(flow()))];
function draw() {
  if (!up) return;
  const left = ' '.repeat(Math.max(0, margin())), placed = row => left + soak(row);
  let rows = ['', LEFT + t('tooSmall')], text = '';
  if (out.columns >= W && out.rows >= 24) {
    const over = picture ? [...Array(above()).fill(''), ...picture(image, still ? 0 : Math.floor(Date.now() / 100) % LOOP).map(row => ' '.repeat(side()) + row)] : head().map(placed);
    rows = [...over, '', ...page(Math.min(ROOM, out.rows - over.length - 2), flow()).map(placed)];
  }
  for (let r = 0; r < out.rows; r++) {
    const row = fill(clip(rows[r] ?? '', out.columns), out.columns);
    if (row !== shown[r]) text += `\x1b[${r + 1};1H${shown[r] = row}`;
  }
  // 2026: the terminal shows it all at once, if it knows how.
  if (text) out.write(`\x1b[?2026h${text}\x1b[?2026l`);
}
