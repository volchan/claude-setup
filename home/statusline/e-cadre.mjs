// E — Frame: the session and the project in the top border, two gauges beside two, the background work, then badges and alerts.
import { P, T, L, bar, bold, clip, fg, pct, pad, short, firstFit, vlen, run } from './lib.mjs';
export const name = 'Cadre';
const line = s => fg(T.frame, s), join = (parts, sep) => parts.filter(Boolean).join(sep);

// The cells that texts take in a border: corners and dashes, a space around each text.
const taken = parts => parts.filter(Boolean).reduce((n, p) => n + vlen(p) + 3, 3);
function border(w, l, r, left, ...right) {
  const start = l + '─' + (left && ' '), end = right.filter(Boolean).map(s => ` ${bold(s)} ${line('─')}`).join('');
  return line(start) + bold(left) + (left && ' ') + line('─'.repeat(w - vlen(start + left + end) - (left ? 2 : 1))) + end + line(r);
}

// The folder keeps 40% of the room at least, the branch takes the rest. "feat…" alone says nothing.
function project(d, n, word) {
  const dir = short(d.dirName, Math.min(n, Math.max(Math.floor(n * 0.4), n - 2 - vlen(d.branch), n < 30 ? n : word)));
  const cut = short(d.branch, n - 2 - vlen(dir)), branch = cut === d.branch || vlen(cut) >= 10 ? cut : '';
  const added = d.added && n - vlen(dir) - vlen(branch) - 2 > vlen(P.added(d)) ? P.added(d) : '';
  return join([join([dir && P.dir(d, dir), added], ' '), branch && P.branch(branch)], '  ');
}

// When it is narrow, the spaces go first, then the end of the folder, the style, "thinking", the folder, and the last flags.
function top(d) {
  const { w } = d, first = [P.account(d), P.model(d), P.agent(d)].filter(Boolean), then = [P.mode(d), P.effort(d)];
  const flags = (...more) => [...first, ...then, ...more].filter(Boolean), calm = flags(P.fast(d));
  const sets = [flags(P.thinking(d), P.fast(d), P.style(d)), flags(P.thinking(d), P.fast(d)), calm];
  const size = vlen(d.dirName), word = Math.min(14, size, vlen(d.dirName.split(/(?<=.)[-_/. ]/)[0]) + 1), whole = size > 14 ? word : size;
  const choices = [[sets[0], '  ', whole], [sets[0], ' ', whole], ...sets.map(s => [s, ' ', word]), ...sets.map(s => [s, ' ', 0])];
  for (let n = calm.length - 1; n >= first.length; n--) choices.push([calm.slice(0, n), ' ', 0]);
  for (const [parts, sep, need] of choices) {
    const id = join(parts, sep), room = w - taken([id]) - 3;
    if (need ? room >= need : taken([id]) <= w) return border(w, '╭', '╮', id, need ? project(d, room, word) : '');
  }
  return border(w, '╭', '╮', clip(join(first, ' '), w - 6));
}

// Two by two: the short term at the left, the week at the right. In under 72 cells, the tokens and the days go. What has no room
// for the whole of it is left out: half a time says nothing.
function gauges(d, n) {
  const tight = n < 72, number = L.pct(100).length + 1, left = tight ? 6 : 10, right = tight ? 0 : L.days[0].length + 7;
  const day = q => tight ? '' : P.reset(d, q);
  const label = short(d.qm?.name ?? '', tight ? 8 : 12), names = Math.max(6, vlen(label) + 1);
  const size = Math.max(1, Math.floor((n - 4 - names - 2 * number - left - right - 3) / 2));
  const cell = (name, start, p, more, end) => {
    const cells = start + size + number + end, text = p == null ? fg(T.dim, '–') : pct(p);
    return pad(clip(pad(fg(T.dim, name), start) + bold(bar(p, size)) + ' '.repeat(Math.max(0, number - vlen(text))) + text + (vlen(more) < end ? ` ${more}` : ''), cells), cells);
  };
  // No quota after an answer: the account has none.
  const quotas = d.q5 || d.q7 || d.qm || !d.ctx.used, rest = names + size + number + right;
  return [[cell('ctx', 4, d.ctx.pct, tight ? '' : P.tokens(d), left), quotas && cell(L.week, names, d.q7?.pct, day(d.q7), right)],
    [quotas && cell('5h', 4, d.q5?.pct, P.reset(d, d.q5, tight ? 86400 : 0), left), d.qm && cell(label, names, d.qm.pct, day(d.qm), right)]].map(([a, b]) => pad(a || '', n - rest) + (b || ''));
}

// The work at the left, the cache at the right end. The cache goes only when the shortest form of the work needs its room.
function work(d, n) {
  const forms = P.work(d), [long, brief] = P.cache(d);
  for (const [cache, texts] of [[long, forms.slice(0, 1)], [brief, forms]]) {
    const text = texts.find(s => vlen(s) + 3 + vlen(cache) <= n);
    if (text) return pad(text, n - vlen(cache)) + cache;
  }
  return firstFit(n, forms);
}

// What gets shorter, in this order: the new version, the credits, the last alert. Then the badges leave their place to the first alert.
function bottom(d) {
  const { w } = d, news = P.newer(d), credit = P.credit(d), full = P.full(d), alerts = [];
  for (let k = full.length; k >= (credit.length || !full.length ? 0 : 1); k--) {
    for (const paid of credit.length ? credit.slice(0, k ? 2 : 3) : ['']) alerts.push([paid, ...full.slice(0, k)]);
  }
  for (const badges of [P.badges(d, w <= 100), '']) for (const hot of alerts) for (const newer of news) {
    if (taken([badges, ...hot, newer]) <= w) return border(w, '╰', '╯', badges, ...hot, newer);
  }
  return border(w, '╰', '╯', '');
}

// Always 5 rows: a constant height stops Claude Code's prompt area from jumping.
export function render(d) {
  const n = d.w - 4;
  return [top(d), ...[...gauges(d, n), work(d, n)].map(s => `${line('│')} ${pad(s, n)} ${line('│')}`), bottom(d)];
}
run(import.meta, render);
