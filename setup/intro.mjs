// The picture that opens a first install in a terminal: a room at night, with a screen that shows the name and a bar for each part of
// this setup. It only draws: stage.mjs shows it.
// Pixel art in half blocks: a cell of the terminal is two square pixels.
export const W = 80, ROWS = 22;
const H = 2 * ROWS;
// In frames: the name fills, its light comes on, the intro ends. Then the steps of a loop.
const FILL = 82, LIT = 96;
export const END = 132, LOOP = 48;
// The inside of the screen, and the top of the floor.
const SX = 14, SY = 4, FLOOR = 33;

// Each ink in 24 bits, and in 256 colours.
const INKS = {
  void: ['#07031a', 16], night: ['#110930', 16], deep: ['#1d1147', 53], violet: ['#34206e', 54], purple: ['#5b2d9c', 55],
  orchid: ['#9a4be0', 135], lilac: ['#c9a2ff', 183], wine: ['#4a0d4f', 53], magenta: ['#b0188f', 126], pink: ['#ff3fa4', 205],
  hot: ['#ff8fd0', 212], blush: ['#ffd6ee', 225], white: ['#ffffff', 231], cyan: ['#35d6ff', 45], ice: ['#b8f4ff', 159],
  orange: ['#ff6a3d', 203], amber: ['#ffb43a', 215], sand: ['#ffe08a', 222], green: ['#3dffa2', 48],
};
// The parts in their order, with the inks of the bar and of the label.
const PARTS = [['status line', 'pink', 'hot'], ['skills', 'cyan', 'ice'], ['commands', 'amber', 'sand'], ['hooks', 'orchid', 'lilac'], ['rules', 'green', 'ice'], ['plugins', 'lilac', 'blush']];
// Each word with its top row.
const WORDS = [[5, [
  '##  ##  ####  ##      ##### ##  ##  ####  ##  ##',
  '##  ## ###### ##     ###### ##  ## ###### ### ##',
  '##  ## ##  ## ##     ##     ##  ## ##  ## ### ##',
  '##  ## ##  ## ##     ##     ##  ## ##  ## ######',
  '### ## ##  ## ##     ##     ###### ###### ######',
  '###### ##  ## ##     ##     ###### ###### ######',
  ' ####  ##  ## ##     ##     ##  ## ##  ## ## ###',
  '  ###  ###### ###### ###### ##  ## ##  ## ## ###',
  '  ##    ####  ######  ##### ##  ## ##  ## ##  ##',
]], [16, [
  ' #####  ####  #####  ######',
  '###### ###### ###### ######',
  '##     ##  ## ##  ## ##',
  '##     ##  ## ##  ## ##',
  '##     ##  ## ##  ## #####',
  '##     ##  ## ##  ## #####',
  '##     ##  ## ##  ## ##',
  '###### ###### ###### ######',
  ' #####  ####  #####  ######',
]]];
const WARM = ['sand', 'sand', 'sand', 'amber', 'amber', 'orange', 'pink', 'pink', 'magenta'];
const CODE = ['pink', 'cyan', 'lilac', 'amber', 'orchid'];

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
// The ink of a ramp for t in 0..1. Between two inks the rows alternate.
function shade(ramp, t, y) {
  const at = clamp(t, 0, 1) * (ramp.length - 1), step = Math.floor(at);
  return ramp[Math.min(ramp.length - 1, step + (at - step > (y & 1 ? 0.67 : 0.33) ? 1 : 0))];
}

// Frame f at step k of the loop, as the ink of each pixel and texts of [row, column, text, ink]. A part of which there are 0 has no row.
function room(f, k, counts) {
  const px = Array(W * H), texts = [];
  const put = (x, y, ink) => { if (x >= 0 && x < W && y >= 0 && y < H) px[y * W + x] = ink; };
  const rect = (x0, y0, w, h, ink) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) put(x, y, ink); };
  const line = (x0, y0, x1, y1, ink) => {
    const steps = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)));
    for (let s = 0; s <= steps; s++) put(Math.round(x0 + ((x1 - x0) * s) / steps), Math.round(y0 + ((y1 - y0) * s) / steps), ink);
  };

  // Whatever their number, the last one comes at the same time, on the last row of the name, and the light is as strong.
  const parts = PARTS.filter(([part]) => counts[part] !== 0), first = SY / 2 + 5 + PARTS.length - parts.length;
  const listed = n => 6 + Math.round((n * 60) / (parts.length - 1));
  const there = parts.map((_, n) => clamp((f - listed(n)) / 14, 0, 1)), sum = (there.reduce((a, b) => a + b) * PARTS.length) / parts.length;
  const name = clamp((f - FILL) / 14, 0, 1);
  // The light of the name: 0 off, 1 half, 2 on, 3 the flash as it is struck.
  const on = f < LIT ? 0 : [3, 3, 0, 0, 1, 1, 1][f - LIT] ?? 2;
  const light = on > 1 ? 1 : 0.15 + sum * 0.08 + name * 0.2;
  const lit = (before, after) => (sum > 3 ? after : before);

  // The back wall: its light falls off around the screen, with one ink per cell.
  for (let y = 0; y < FLOOR; y++) for (let x = 0; x < W; x++) {
    const dx = Math.max(SX - 2 - x, 0, x - SX - 53), dy = Math.max(SY - 2 - (y | 1), 0, (y & ~1) - SY - 24);
    put(x, y, shade(['void', 'night', 'deep', 'violet', 'purple'], light * 0.9 * Math.max(0, 1 - Math.hypot(dx, dy * 1.4) / 20) ** 1.5, 0));
  }
  // The floor, with boards that run to a point behind the wall.
  for (let y = FLOOR; y < H; y++) for (let x = 0; x < W; x++) {
    put(x, y, shade(['void', 'night', 'deep', 'violet'], light * (x >= SX - 2 && x <= SX + 53 ? 1 : 0.55) * (1 - (y - FLOOR) / (H - FLOOR + 2)), y));
  }
  for (let x = -60; x <= 140; x += 25) line(40 + ((x - 40) * 10) / (H - FLOOR + 10), FLOOR, x, H - 1, 'void');
  rect(0, FLOOR, W, 1, lit('violet', 'purple'));
  // The side walls.
  for (let y = 0; y < H; y++) {
    const width = 5 + Math.max(0, Math.round((y - 28) / 1.6));
    for (let x = 0; x < width; x++) {
      const ink = x === width - 1 ? lit('deep', 'violet') : shade(['void', 'night', 'deep'], light * 0.6 * (x / width), y);
      put(x, y, ink);
      put(W - 1 - x, y, ink);
    }
  }

  // The screen.
  rect(SX - 2, SY - 2, 56, 27, on > 1 ? 'orchid' : lit('violet', 'purple'));
  rect(SX - 1, SY - 1, 54, 25, on === 3 ? 'wine' : 'void');
  parts.forEach(([part, bar, label], n) => {
    if (f < listed(n)) return;
    const row = first + n, full = Math.round(there[n] * 8);
    texts.push([row, SX + 30, counts[part] ? `${part} ${counts[part]}` : part, label]);
    texts.push([row, SX + 42, '━'.repeat(full), bar], [row, SX + 42 + full, '━'.repeat(8 - full), 'violet']);
  });
  const edge = Math.round(name * 50);
  for (const [top, rows] of WORDS) rows.forEach((row, y) => [...row].forEach((pixel, x) => {
    if (pixel === '#') put(SX + 1 + x, top + y, on ? ['magenta', WARM[y], 'white'][on - 1] : x >= edge ? 'night' : x >= edge - 2 ? 'white' : WARM[y]);
  }));
  texts.push([SY / 2 + 13, SX, 'a Claude Code setup'.slice(0, Math.max(0, f - LIT - 8)), 'sand']);

  // The desk, and the laptop where an agent writes once the intro is over.
  rect(46, 39, 30, 1, lit('violet', 'orchid'));
  rect(46, 40, 30, 2, 'deep');
  for (const x of [48, 72]) rect(x, 42, 2, 2, 'night');
  rect(51, 26, 22, 13, lit('violet', 'purple'));
  rect(52, 27, 20, 11, 'night');
  rect(49, 39, 26, 1, lit('purple', 'lilac'));
  if (f < END) put(53, 28, 'purple');
  else {
    // Five lines of code, a word at a time, then the page turns.
    const now = Math.min(4, Math.floor(k / 8)), turning = k >= LOOP - 5;
    for (let row = 0; row <= now; row++) {
      const y = 28 + 2 * row, end = 53 + Math.round((18 - 2 * (row % 3)) * clamp((k - row * 8) / 6, 0, 1));
      if (k < LOOP - 5 + row) {
        for (let x = 53 + 2 * (row % 3), word = 0; x < end; word++) {
          const length = 2 + Math.floor(((((row * 7 + 21 + word) * 2654435761) >>> 0) % 1000) / 250);
          rect(x, y, Math.min(length, end - x), 1, CODE[(row + 3 + word) % CODE.length]);
          x += length + 1;
        }
      }
      if (row === now && k % 6 < 3) rect(turning ? 53 : end, turning ? 28 : y, 1, 2, 'sand');
    }
  }

  // The plant: a pot, three stems and their round leaves, with light on the side of the screen.
  for (const [x, y, r] of [[0, 31, 3], [9, 29, 3], [4, 25, 4]]) {
    line(5, 37, x, y, 'void');
    for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) {
      if (u * u + v * v <= r * r + 1) put(x + u, y + v, (u + 1) ** 2 + (v - 1) ** 2 > r * r + 1 ? lit('void', 'purple') : 'void');
    }
  }
  rect(2, 37, 7, 5, 'void');
  rect(2, 37, 7, 1, lit('night', 'purple'));
  return { px, texts, border: lit('violet', 'purple') };
}

export const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
export const isLight = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b > 127;
// How deep a pixel is in a rectangle with round corners. Below 0 it is outside.
function inset(at, radius) {
  const x = at % W, y = Math.floor(at / W), dx = Math.min(x, W - 1 - x), dy = Math.min(y, H - 1 - y);
  return Math.floor(dx >= radius || dy >= radius ? Math.min(dx, dy) : radius - Math.hypot(radius - dx, radius - dy));
}
// How much of the background is in each ring of pixels, from the outside in.
const FADE = [0.86, 0.68, 0.5, 0.32, 0.16];

// Gives paint(f, k): the rows of a frame, as text with its colours.
// ground: the background of the terminal, [r, g, b]. The picture fades to a dark one. It has a border on a light or unknown one, and
// in 256 colours (few), which have no good mix. counts: the number to show next to a part.
export function look({ ground, few, counts = {} }) {
  const fades = !!ground && !few && !isLight(ground);
  const rings = fades ? [...FADE, 0] : [0, 0], depths = Array.from({ length: W * H }, (_, at) => Math.min(inset(at, fades ? 6 : 3), rings.length - 1));
  const colours = rings.map(share => Object.fromEntries(Object.entries(INKS).map(([name, [hex, number]]) => {
    const mixed = rgb(hex).map((v, i) => Math.round(v + (share && (ground[i] - v) * share)));
    return [name, few ? `5;${number}` : `2;${mixed.join(';')}`];
  })));
  return (f, k) => {
    const { px, texts, border } = room(f, k, counts);
    // What follows 38; or 48; in its escape code, or null for the background of the terminal.
    const colour = (at, ink) => (depths[at] < 0 ? null : colours[depths[at]][!fades && !depths[at] ? border : ink]);
    const cells = Array.from({ length: ROWS * W }, (_, i) => {
      const at = i + Math.floor(i / W) * W, top = colour(at, px[at]), bottom = colour(at + W, px[at + W]);
      // Half a cell stays the background of the terminal when only the other half is drawn.
      return top === null ? [bottom === null ? ' ' : '▄', bottom, null] : [top === bottom ? ' ' : '▀', top, bottom];
    });
    for (const [row, column, text, ink] of texts) [...text].forEach((char, i) => {
      const cell = row * W + column + i;
      if (char !== ' ') cells[cell] = [char, colour(cell + row * W, ink), cells[cell][2]];
    });
    return Array.from({ length: ROWS }, (_, row) => {
      let line = '', fg, bg = null;
      for (const [char, front, back] of cells.slice(row * W, (row + 1) * W)) {
        if (char !== ' ' && front !== fg) line += `\x1b[38;${fg = front}m`;
        if (back !== bg) line += (bg = back) === null ? '\x1b[49m' : `\x1b[48;${back}m`;
        line += char;
      }
      return `${line}\x1b[0m`;
    });
  };
}
