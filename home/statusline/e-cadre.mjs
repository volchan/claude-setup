// E — Frame: a herdr island drawn with box characters, title and footer in the border, dot gauges.
import { P, T, L, fg, fit, firstFit, vlen, SEP, run } from './lib.mjs';
export const name = 'Cadre';
export function render(d) {
  const w = d.w, in_ = w - 4, b = s => fg(T.track, s), j = (...a) => a.filter(Boolean).join(' ');
  const edge = (l, r, left, right) => {
    left = fit(Math.floor(in_ * 0.6) - 2, left, fg(T.dim, ' · ')); right = fit(in_ - vlen(left) - 6, right, fg(T.dim, ' · '));
    return b(l + '─ ') + left + b(' ' + '─'.repeat(Math.max(1, w - vlen(left) - vlen(right) - (right ? 8 : 6))) + (right ? ' ' : '')) + right + b((right ? ' ' : '') + '─' + r);
  };
  // Empty rows stay as blank framed rows: a constant height stops Claude Code's prompt area from jumping.
  const body = (s = '') => b('│ ') + s + ' '.repeat(Math.max(0, in_ - vlen(s))) + b(' │');
  const gauge = (label, q, n, reset) => j(P.gauge(label, q.pct, n, 'dot'), reset && P.reset(d, q));
  const gauges = (n, extra, resets = true) => [j(P.gauge('ctx', d.ctx.pct, n, 'dot'), extra && P.tokens(d)),
    d.q5 && gauge('5h', d.q5, n, resets),
    d.q7 && gauge(L.week, d.q7, n, resets),
    // Usually the same reset as the weekly quota: not repeated.
    ...d.models.map(m => gauge(m.name, m, n, resets && !(Math.abs(m.reset - d.q7?.reset) < 60)))].filter(Boolean);
  const g = (n, extra) => () => gauges(n, extra).join('   ');
  // With one more gauge, the narrowest row gives up the reset times, then whole gauges from the end.
  const narrow = d.models.length ? [() => fit(in_, gauges(0, false, false).map((s, i) => [s, i]), '  ')] : [];
  // The credits come first: what they cost now matters more than when another quota will be full.
  const credit = [P.credit(d), P.credit(d, true)].find(s => vlen(s) <= in_);
  const warnings = (long, paid = credit, room = Infinity) => fit(room, [paid, P.proj(d.q5, 'warn', long, '5h'), P.proj(d.q7, 'warn', long, L.week)].map(s => [s, 0]), '   ');
  return [
    edge('╭', '╮', [[P.account(d), 0], [P.model(d), 0], [P.flags(d), 1]], [[P.dir(d), 0], [P.branch(d), 0]]),
    body(firstFit(in_, g(12, true), g(10, true), g(8, true), g(6, false), g(4, false), g(0, false), ...narrow)),
    body(credit ? firstFit(in_, () => warnings(true), () => warnings(false), () => warnings(false, P.credit(d, true)), () => warnings(false, credit, in_)) : warnings(true, '', in_)),
    body(fit(in_, [[P.tools(d, w < 100 ? 2 : 4), 0]])),
    body(fit(in_, [[P.agents(d, w < 100 ? 16 : 30), 0], [P.todos(d, w < 100 ? 14 : 28), 0]], SEP)),
    body(fit(in_, [[P.dur(d), 0], [P.api(d), 4], [P.lines(d), 1], [d.cache ? j(fg(T.dim, 'cache'), P.cache(d)) : '', 2], [P.counts(d), 3]], fg(T.dim, ' · '))),
    edge('╰', '╯', [[P.badges(d, w < 100), 0]], [[P.session(d, 28), 0], [P.version(d), 5], [P.newer(d), 6]]),
  ];
}
run(import.meta, render);
