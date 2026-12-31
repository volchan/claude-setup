// What the installer says on a terminal while it works, and once it is done. Without one, it prints its own lines instead.
import { unit, unitsOf } from './files.mjs';
import { adds, named, yours } from './menu.mjs';
import { home, literal, marketplaceOf, pinOf } from './merge.mjs';
import { alive, band, blocks, bold, cut, dot, ends, fill, flow, frame, ink, label, line, PANES, plain, PROSE, rule, say, show, showBelow, sign, up, wide, wrap } from './stage.mjs';
import { listed, spoken, t } from './texts.mjs';
import { version } from './version.mjs';

const about = () => ink.quiet(`Volchan code ${version}`);
const bare = name => name.replace(/@.*/, ''), clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const title = (folder, what) => say('', `  ${ends(`${sign('Volchan code')}  ${folder}`, ink.quiet(what))}`, '');
const row = (label, text) => wrap(text, Math.min(PROSE, flow() - 14)).forEach((l, i) => say(`  ${fill(i ? '' : ink.quiet(label), 14)}${l}`));
const rows = all => all.filter(([, text]) => text).forEach(([label, text]) => row(label, text));
// Last, in the column of the summary: from `margin` to where its rows end, or the window if that is narrower. Under "note: " and the like,
// the next lines are under the text. A command stays whole, and a line of code, which starts with a space: to be copied.
function told(notes, run, margin = 2) {
  const width = Math.min(2 + Math.min(PROSE + 14, flow()), process.stdout.columns || Infinity) - margin, commands = commandsIn(run);
  return notes.flatMap(note => note.split('\n')).flatMap(line => {
    const label = /^[^ :]+: /.exec(line)?.[0] ?? '', text = line.slice(label.length).replace(commands, one => one.replaceAll(' ', '\u00a0'));
    return (/^\s/.test(line) ? [line] : wrap(text, width - wide(label))).map((part, i) => `${' '.repeat(margin)}${i ? ' '.repeat(wide(label)) : label}${part}`);
  });
}
// The commands that a note names, as run() writes them for this account and this system, and the paths that can hold a space: those in the home
// folder, and that of Node.js on Windows, at the end of its note.
function commandsIn(run) {
  const [setup, claude] = ['./install.sh', 'claude plugin x'].map(command => literal(run(command).replaceAll('\u00a0', ' ')));
  return new RegExp(`${setup}(?: --(?:account|take|version) \\S+| -[-\\w]*)*|${claude.slice(0, -1)}(?:install|uninstall|marketplace (?:add|remove)) \\S+|node "[^"]*" uninstall|\\S*plannotator uninstall|${literal(home)}|(?<=: )[A-Z]:[\\\\/].*$`, 'g');
}
const finished = (what, next, ...more) => say('', `  ${ink.green('✓')} ${bold(what)} ${next}`, ...more, '');
const later = (what, command) => `    ${ink.quiet(what)} ${command}`;
// The names of settings given as "name=value".
const keys = settings => settings.map(s => s.split('=')[0]);

// Follows an install, or an uninstall when `removes`: under the picture, under the title of a run that asks nothing, or as lines. live: from
// liveLog(). Gives begin(name, again), then end(name) or fail(name), called for each source and plugin.
export function follow({ sources, todo, updates }, isNew, live, removes) {
  const start = Date.now(), items = [...Object.keys(sources).map(name => ({ name, isSource: true, of: name })), ...[...updates, ...todo].map(name => ({ name, of: marketplaceOf(name) }))];
  const all = { source: items.filter(i => i.isSource), plugin: items.filter(i => !i.isSource) }, past = () => (Date.now() - start) / 1000;
  const run = { items, ...all, removes, live, past, states: new Map(), now: undefined, isAgain: false, isOver: false };
  const draw = (room, width) => panel(run, room, width);
  if (up) show(draw);
  else if (!plain && items.length) showBelow(draw);
  else if (isNew && items.length) say('', t('installing'), `  ${t('filesDone')}`);
  const set = (name, state) => { run.states.set(name, state); };
  return {
    past,
    installed: () => all.plugin.filter(i => run.states.get(i.name) === 'done').length,
    total: all.plugin.length,
    begin(name, isAgain) {
      const item = items.find(i => i.name === name), kind = item.isSource ? 'source' : 'plugin', n = all[kind].indexOf(item) + 1;
      Object.assign(run, { now: item, isAgain });
      set(name, 'runs');
      if (plain && isNew && !isAgain && (item.isSource ? n === 1 : n % 10 === 1)) say(`  ${t(`${kind}Of`, n, all[kind].length)}`);
    },
    // The program of plannotator, after the plugins: it counts for none of them.
    program: state => Object.assign(run, { program: state }),
    end: name => set(name, 'done'),
    fail: name => set(name, 'failed'),
    close() { Object.assign(run, { isOver: true, ended: past() }); if (!up) showBelow(); },
  };
}

// waits, runs, done or failed. A plugin at a commit has failed with its source, until that one is tried again: the installer does not try
// it. At the end, what still waits was given up.
function stateOf(run, { name, isSource, of }) {
  const state = run.states.get(name) ?? 'waits';
  if (state === 'waits' && (run.isOver || (!isSource && pinOf(of) && run.states.get(of) === 'failed'))) return 'failed';
  return state;
}
const NAMES = 24, TABLE = 40;
// A row of the left side, with its margins, so that a band goes from line to line.
const cells = text => ` ${fill(text, TABLE)} `;
const bad = text => bold(ink.red(text)), same = text => text;
const mark = state => ({ failed: () => bad('×'), done: () => bold(ink.green('✓')), runs: alive, waits: () => line.violet('·') })[state]();
// The progress of an install: two bars, the sources over the plugins, each under how many are done. Then a table about the stage of now, in
// words, then in numbers. The log is next to it, or takes the width of a narrow window. What it says is what is done, never what runs.
function panel(run, room, width) {
  const { items, source, plugin, now, program, isAgain, isOver, removes, live } = run, side = width >= PANES && items.length ? TABLE : 0, states = list => list.map(i => stateOf(run, i)), count = (list, state) => states(list).filter(s => s === state).length;
  const lost = count(plugin, 'failed'), loading = !!source.length && !isOver && !isAgain && (!now || now.isSource);
  const stages = [[source, 'sourcesIn'], [plugin, removes ? 'pluginsOut' : 'pluginsIn']].filter(([list]) => list.length).map(([list, what]) => {
    const all = states(list), done = count(list, 'done'), begun = all.some(s => s !== 'waits');
    return { all, name: t(what), pen: begun ? same : ink.quiet, number: (begun ? bold : ink.quiet)(`${done} / ${list.length}`),
      sign: all.includes('runs') ? alive() : done === list.length ? ink.green('✓') : all.includes('waits') ? line.violet('·') : bad('!') };
  });
  if (program) stages.push({ all: [], name: t('programStep'), pen: same, number: '', sign: mark(program) });
  const [verb, name] = program === 'runs' ? ['adding', 'plannotator'] : !now ? ['yourFiles'] : isAgain ? ['again', now.name] : [now.isSource ? 'downloading' : removes ? 'removing' : 'adding', now.name];
  const missing = lost ? t('plugin_', lost) : count(source, 'failed') ? t('source_', count(source, 'failed')) : '';
  const title = isOver ? label(missing ? '!' : '✓', missing ? t('doneWithout', missing) : t('allIn')) : label(dot(), t(verb), ...(name ? [bare(name)] : []));
  const time = bold(clock(run.ended ?? run.past())), lacks = [t('lacks', lost), lost].map(text => (lost && !isOver && !removes ? `${bad(`× ${text}`)} ${line.orchid('──')} ` : '') + time);
  const above = side ? [] : stages.flatMap(({ sign, number, name, pen, all }, i) => [...(i ? [''] : []), number ? fill(`${sign} ${number} ${pen(name[0].toLowerCase() + name.slice(1))}`, 32) + blocks(all, width - 36) : `${sign} ${pen(name)}`]);
  const height = room - 2 - (above.length && above.length + 1);
  const left = side ? [...stages.flatMap(({ sign, name, number, pen, all }) => [cells(ends(`${sign} ${pen(name)}`, number, TABLE)), ...(all.length ? [cells(blocks(all, TABLE))] : []), '']), ...[...new Set(items.map(i => i.of))].map(name => tableRow(run, name, loading)), ''] : [];
  return frame({ title, right: width - wide(title) - wide(lacks[0]) > 9 ? lacks[0] : lacks[1], above, side, left: [...left, ...under(run, loading, height - left.length).map(cells)], width,
    height, rows: live.rows(height, width - 4 - (side && side + 3)), foot: ink.quiet(removes ? '' : t(tipOf(run))) });
}
// The row of a source: how its download goes, or how many of its plugins are done.
function tableRow({ source, plugin, ...run }, name, loading) {
  const from = source.find(i => i.name === name), got = from ? stateOf(run, from) : 'done', own = plugin.filter(i => i.of === name), all = own.map(i => stateOf(run, i)), done = all.filter(s => s === 'done').length;
  const isBusy = got === 'runs' || all.includes('runs'), isInWords = loading || !own.length, hasBegun = isInWords ? got !== 'waits' : done > 0 || isBusy, pen = hasBegun ? same : ink.quiet;
  let sign = mark(got), says = pen({ done: t('here'), runs: t('running'), waits: t('coming'), failed: '' }[got]);
  if (!isInWords) {
    sign = isBusy ? alive() : done === own.length ? ink.green('✓') : all.includes('waits') ? line.violet('·') : bad(done ? '!' : '×');
    says = pen(`${done} / ${own.length}`);
  }
  const row = cells(ends(`${sign} ${(got === 'failed' ? bad : pen)(cut(name, NAMES))}`, says, TABLE));
  return isBusy ? band(row) : row;
}
// The bottom edge: what the setup does, or why a download seems to do nothing.
const tipOf = ({ now, isOver, live, past }) => (now?.isSource && !isOver && live.silence() > 3000 ? 'silent' : `tip${1 + (Math.floor(past() / 9) % 5)}`);
// Under the table: what comes next, the plugins around the one that runs, or those that failed. The row of a failed source says it already.
function under(run, loading, rows) {
  const { source, plugin, now, isAgain, isOver } = run, isLost = i => stateOf(run, i) === 'failed';
  if (rows < 1 || !now) return [];
  if (loading) return plugin.length ? wrap(source.some(isLost) ? t('retried') : t('before', source.length > 1 ? plugin.length : 1, source.length), TABLE).slice(0, rows).map(ink.quiet) : [];
  if (isOver || isAgain) {
    const lost = plugin.filter(i => isLost(i) && !source.some(s => s.name === i.of && isLost(s))), more = lost.length > rows;
    return [...lost.slice(0, more ? rows - 1 : rows).map(i => `${mark('failed')} ${cut(bare(i.name), TABLE - 2)}`), ...(more ? [ink.quiet(`  ${t('more', lost.length - rows + 1)}`)] : [])];
  }
  const from = Math.max(0, Math.min(plugin.length - rows, plugin.indexOf(now) - Math.min(2, rows >> 1)));
  return plugin.slice(from, from + rows).map(i => {
    const state = stateOf(run, i);
    return `${mark(state)} ${({ runs: text => bold(ink.cyan(text)), waits: ink.quiet }[state] ?? same)(cut(bare(i.name), TABLE - 2))}`;
  });
}

// Why something is missing, a line for each: a source that failed says how many plugins it takes away. One reason for all is said once: the
// network.
function reasons({ failed, down }, missing) {
  const tried = [...failed].filter(([, f]) => f.tried), all = new Set(tried.map(([, f]) => f.reason)), many = t('plugin_', missing), network = down ? [t('networkDown')] : [];
  if (all.size === 1 && missing > 2) return [`${many}. ${[...network, ...all].join(t('colon'))}`];
  const without = name => [...failed.keys()].filter(one => one.endsWith(`@${name}`)).length;
  return [...(down ? [`${many}. ${network}`] : []), ...tried.filter(([name]) => !name.includes('@') || !failed.has(marketplaceOf(name))).map(([name, { reason }]) => `${bare(name)}${without(name) ? ` (${t('plugin_', without(name))})` : ''}${t('colon')}${reason}`)];
}
const missingOf = ({ failed }, waiting) => [...failed.keys()].filter(name => name.includes('@')).length + waiting.length;
// What a run took the place of: files and settings of the person.
const replacedBy = ({ actions, settings }) => [...['replace', 'remove'].flatMap(verb => unitsOf(actions.filter(a => a.theirs), verb)), ...keys(settings.updated)];

// About the program of plannotator: { reason: why it was not installed, state: 'offPath' when it is there, noSkills: why some are missing,
// skills: how many it brought when it was here before, command: what the person has to run or to write, line: { file, isAdded } when a new
// terminal has it on its PATH }.
const aboutProgram = ({ reason, state, noSkills, skills, command, line }, run) => [
  ...(skills ? [t('programSkills', skills)] : []),
  ...(reason ? [t('programFailed', reason)] : []), ...(noSkills ? [t('programNoSkills', noSkills)] : []),
  ...(line ? [t(line.isAdded ? 'programLine' : 'programLineThere', line.file)] : []),
  ...(command ? [state === 'offPath' ? t('programOffPath') : t(process.platform === 'win32' ? 'programNeededWindows' : 'programNeeded', run('./install.sh'))] : []),
];
// Under the text when it fits, else from the first column. Never folded by us: copied from the screen, it is one line.
const commandOf = ({ command }) => (command ? [(command.length + 16 <= flow() ? ' '.repeat(16) : '') + ink.cyan(command)] : []);

// A first install. Normal text, which stays in the terminal. What to do next is last: it is the closest to the prompt.
// result: from installPlugins. command: what starts Claude Code. program: about that of plannotator, see aboutProgram(). run(text): the commands of this account.
export function theEnd({ ready, result, seconds, installed, folder, backup, command, signIn, lang, kept, notes, run, caveman, program, lines }) {
  const { settings, wanted: { sources, waiting } } = ready, missing = missingOf(result, waiting), time = seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
  const things = adds(ready).words('command_', 'skill_', 'hook_', 'theme_', 'line_', 'instructions_', 'setting_', 'rule_'), took = replacedBy(ready);
  if (installed) things.push(t('from', t('plugin_', installed), t('source_', Object.keys(sources).filter(name => !result.failed.has(name)).length)));
  if (program.isAdded) things.push(t('programAdded'));
  things.push(...lines);
  const before = program.line ? t(signIn ? 'openTerminal' : 'closeAndOpen') : signIn ? '' : t('closeAll');
  const next = [
    ...(before ? [[before]] : []), [t(before ? 'thenInProject' : 'inProject'), command], ...(signIn ? [[t('signIn')]] : []), [t('askIt'), t('firstQuestion')], ...(missing ? [[t('forMissing'), run('./install.sh')]] : []),
  ].map(([text, cmd], i) => `${bold(ink.pink(i + 1))}  ${cmd ? fill(text, 33) + bold(ink.cyan(cmd)) : text}`);
  const facts = [
    ...reasons(result, missing).map(text => [t('missing'), text, 'amber']), [t('Added'), things.join(', ')], took.length && [t('replaced'), t('yoursIn', took.join(', '), backup)], kept.length && [t('kept'), kept.join(', ')],
    [t('languages'), t('languagesFact', named(settings.language), named(lang))],
    installed && [t('refuse'), t('onePlugin', ink.cyan(run('claude plugin uninstall <name>')))], [t('undo'), t('allUndo', ink.cyan(run('./install.sh --uninstall')))],
    ...aboutProgram(program, run).map(text => ['Plannotator', text, program.skills ? '' : 'amber']),
  ].filter(Boolean);
  say(
    '', `  ${ends(`${missing ? bold('!') : ink.green('✓')} ${bold(t('installed', folder) + (missing ? t('without', t('plugin_', missing)) : ''))}`, ink.quiet(`${version} · ${time}`))}`, '',
    ...facts.flatMap(([label, text, name]) => wrap(text, Math.min(PROSE, flow() - 14)).map((l, i) => `    ${fill(i ? '' : name === 'amber' ? bold(ink.amber(label)) : ink.quiet(label), 12)}${l}`)),
    ...commandOf(program), ...(notes.length ? ['', ...told(notes, run, 4)] : []),
    ...(plain ? [''] : ['', `  ${rule()}`]), `  ${bold(t('now'))}`, ...next.map(l => `  ${l}`), '', ...(caveman ? [`  ${ink.quiet(t('headsUp'))}`, ''] : []),
  );
}

// isAnswered: the answer to a question was written.
export const upToDate = (run, isAnswered) => say(`  ${ink.green('✓')} ${bold(t('upToDate'))} ${isAnswered ? '' : `${t('nothing')} `}${about()}`, '', `  ${ink.quiet(t('newer'))} ${run('git pull && ./install.sh')}`, '');
// A dry run. facts: the rows of its screen, which left with it. command: the same run, for real.
export function previewed({ facts, notes, command, run }) {
  if (!plain) rows(facts);
  if (notes.length) say('', ...told(notes, run));
  finished(t('dryRunDone'), `${t('nothing')} ${about()}`, later(t('toDoIt'), command));
}

// An update. changed: it did something. canUndo: something that a restore puts back.
export function updated({ ready, result, changed, canUndo, isAnswered, notes, run, program, lines }) {
  const { actions, settings, differ, noted, wanted: { todo, updates, waiting } } = ready, missing = missingOf(result, waiting);
  const files = verb => unitsOf(actions, verb), names = all => (all.length > 5 ? '' : `${t('colon')}${all.join(', ')}`), isIn = p => !result.failed.has(p);
  const some = (key, all) => (all.length ? [t(key, all.length) + names(all)] : []), plugins = todo.filter(isIn), kept = [...differ.keys(), ...settings.kept], toTake = kept.filter(name => !noted.includes(name));
  const needs = aboutProgram(program, run).map(text => ['Plannotator', text]);
  if (!changed && !missing && !result.failed.size) {
    if (notes.length) say(...told(notes, run), '');
    if (needs.length) { rows(needs); say(...commandOf(program), ''); }
    return upToDate(run, isAnswered);
  }
  rows([
    ...reasons(result, missing).map(text => [t('missing'), text]),
    [t('updated'), [...files('update'), ...files('replace'), ...keys(settings.updated), ...some('plugin_', updates.filter(isIn).map(bare))].join(', ')], [t('removed'), files('remove').join(', ')],
    [t('Added'), [...files('add'), ...some('setting_', keys(settings.added)), ...some('rule_', Object.values(settings.rules).flat()), ...some('plugin_', plugins.map(bare)), ...lines].join(', ')],
    [t('kept'), kept.length && t('youChanged', kept.join(', '))], ['', toTake.length && t('takeIt', ink.cyan(run(`./install.sh --take ${toTake.join(',')}`)))], [t('undo'), canUndo && ink.cyan(run('./install.sh --restore'))], ...needs,
  ]);
  if (program.command) say(...commandOf(program));
  if (notes.length) say('', ...told(notes, run));
  if (missing) say('', `  ${bold('!')} ${t('forMissing')} ${ink.cyan(run('./install.sh'))}`, '');
  else finished(t('updateDone'), `${t('restart')} ${about()}`);
}

// What an uninstall does. left: what only the person has, from whatIsHere(). kept: their files that would else go. plugins: how many go.
// linesIn: the startup files that lose a line of ours. commands: what starts this account, and goes.
export function uninstallRows({ actions, settings, plugins, commands = [], linesIn = [], left, kept = [], backups }) {
  const files = verb => unitsOf(actions, verb), gone = [...new Set(actions.filter(a => a.verb === 'remove').map(a => unit(a.f)))], of = dir => gone.filter(f => f.startsWith(`${dir}/`)).length;
  const back = [...files('restore'), ...settings.back], n = { command_: of('commands'), skill_: of('skills'), hook_: of('hooks'), theme_: of('themes'), line_: of('statusline'), instructions_: of('rules'),
    setting_: settings.keys.filter(key => !key.startsWith('permissions.')).length, rule_: settings.rules, plugin_: plugins };
  return [
    [t('removed'), Object.entries(n).filter(([, many]) => many).map(([key, many]) => t(key, many)).concat(commands, linesIn.map(f => t('lineIn', f))).join(', ')], [t('putBack'), back.length && t('putBackFact', back.length, listed(back))],
    [t('kept'), [...new Set([...kept, ...yours(left)])].join(', ')], [t('backups'), t('backupsFact', backups)],
  ];
}
export function uninstalled({ notes, run, isDone, ...plan }) {
  rows(uninstallRows(plan));
  if (notes.length) say('', ...told(notes, run));
  if (isDone) finished(t('removeDone'), t('restart'), later(t('toHaveIt'), run('./install.sh')));
}

// What a restore does. from: the backup it goes back to: { isFirst: before the first install, isLast, time: when it was made }.
export function restoreRows({ actions, settings, linesIn = [], from: { isFirst, isLast, time }, kept = [], backup }) {
  const files = verb => unitsOf(actions, verb), changed = settings.keys;
  const when = time && `${time.toLocaleDateString(['en-GB', 'fr-FR'][spoken()], { day: 'numeric', month: 'long' })} ${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`;
  return [
    [t('backTo'), isFirst ? t('beforeFirst') : isLast ? t('beforeLast', when) : when],
    [t('restored'), [...files('restore'), ...(changed.length ? [`${t('setting_', changed.length)}${t('colon')}${changed.join(', ')}`] : [])].join(', ')], [t('removed'), [...files('remove'), ...linesIn.map(f => t('lineIn', f))].join(', ')],
    [t('kept'), kept.join(', ')], ['Plugins', t('pluginsNot')], [t('saved'), t('savedFact', backup)],
  ];
}
export function restored({ notes, run, ...plan }) {
  rows(restoreRows(plan));
  if (notes.length) say('', ...told(notes, run));
  finished(t('restoreDone'), t('restart'), later(t('toUndo'), run('./install.sh --restore')));
}

// Ctrl-C. program: the command that installs that of plannotator, when it was on its way. progress: from follow(), while a first install gets its plugins. command: what finishes another run that stopped.
export function stoppedAt({ progress, program, command, run }) {
  if (progress) {
    say('', `  ${ink.amber('■')} ${bold(t('stopped', progress.installed(), progress.total))}`, '');
    rows([[t('finish'), ink.cyan(run('./install.sh'))], [t('remove'), ink.cyan(run('./install.sh --uninstall'))], ...(program ? aboutProgram({ command: program }, run).map(text => ['Plannotator', text]) : [])]);
    say(...commandOf({ command: program }), '');
  } else if (command) say('', `  ${ink.amber('■')} ${bold(t('stoppedBefore'))} ${t('toFinish')} ${ink.cyan(run(command))}`, '');
  else say('', `  ${t('cancelled')}`, '');
}
