// What the installer says on a terminal while it works, and once it is done. Without one, it prints its own lines instead.
import { unit } from './files.mjs';
import { adds, named, yours } from './menu.mjs';
import { bar, bold, ends, fill, ink, plain, rule, say, show, showBelow, sign, up, WIDE, wrap } from './stage.mjs';
import { listed, spoken, t } from './texts.mjs';

const bare = name => name.replace(/@.*/, ''), clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const title = (folder, what) => say('', `  ${ends(`${sign('Volchan code')}  ${folder}`, ink.quiet(what))}`, '');
const row = (label, text) => wrap(text, WIDE - 14).forEach((l, i) => say(`  ${fill(i ? '' : ink.quiet(label), 14)}${l}`));
const rows = all => all.filter(([, text]) => text).forEach(([label, text]) => row(label, text));
// Last, on their own lines: a long command must stay whole to be copied.
const told = notes => notes.flatMap(note => note.split('\n')).map(l => `    ${l}`);
const finished = (what, next, ...more) => say('', `  ${ink.green('✓')} ${bold(what)} ${next}`, ...more, '');
const later = (what, command) => `    ${ink.quiet(what)} ${command}`;
// live: from liveLog().
export const meter = (live, what, i, n) => showBelow(() => [`${fill(what, 18)}${bar((i - 1) / n, 40)} ${ink.quiet(t('of', i, n))}`, '', ...live.rows()]);

// Follows an install: under the picture, as lines, or on one line for an update. A source weighs five plugins: it is a whole clone.
// Gives begin(name, again) and end(name), called for each source and plugin.
export function follow({ sources, todo, updates }, isNew, live) {
  const start = Date.now(), all = { source: Object.keys(sources), plugin: [...updates, ...todo] }, weight = { source: 5, plugin: 1 };
  const total = all.source.length * weight.source + all.plugin.length, past = () => (Date.now() - start) / 1000;
  let doing = t('yourFiles'), done = 0, plugins = 0;
  if (up) show(() => [`${bar(total ? done / total : 1, WIDE - 6)} ${ink.quiet(clock(past()).padStart(5))}`, '', doing, '', ...live.rows(), '', ink.quiet(t(`tip${1 + (Math.floor(past() / 9) % 5)}`))]);
  else if (isNew && total) say('', t('installing'), `  ${t('filesDone')}`);
  const kindOf = name => (all.source.includes(name) ? 'source' : 'plugin');
  return {
    past,
    installed: () => plugins,
    total: all.plugin.length,
    begin(name, again) {
      const kind = kindOf(name), n = all[kind].indexOf(name) + 1, label = t(`${kind}Of`, n, all[kind].length);
      if (up) doing = fill(again ? t('again') : label, 28) + ink.cyan(bare(name));
      else if (!isNew) meter(live, todo.length ? t('newPlugin_', todo.length) : 'Plugins', kind === 'source' ? 1 : n, Math.max(1, all.plugin.length));
      else if (!again && (kind === 'source' ? n === 1 : n % 10 === 1)) say(`  ${label}`);
    },
    end(name) { const kind = kindOf(name); done += weight[kind]; if (kind === 'plugin') plugins++; },
    close() { showBelow(); doing = t(done === total ? 'allIn' : 'stopping'); },
  };
}

// Why something is missing, a line for each. One reason for all is said once: the network.
function reasons({ failed, down }, missing) {
  const tried = [...failed].filter(([, f]) => f.tried), all = new Set(tried.map(([, f]) => f.reason)), many = t('plugin_', missing), network = down ? [t('networkDown')] : [];
  if (all.size === 1 && missing > 2) return [`${many}. ${[...network, ...all].join(t('colon'))}`];
  return [...(down ? [`${many}. ${network}`] : []), ...tried.map(([name, { reason }]) => `${bare(name)}${t('colon')}${reason}`)];
}
const missingOf = ({ failed }, waiting) => [...failed.keys()].filter(name => name.includes('@')).length + waiting.length;
// What a run took the place of: files and settings of the person.
const replacedBy = ({ actions, settings }) => [...new Set(actions.filter(a => a.theirs && a.verb !== 'add').map(a => unit(a.f)))].concat(settings.updated.map(s => s.split('=')[0]));

// A first install. Normal text, which stays in the terminal. What to do next is last: it is the closest to the prompt.
// result: from installPlugins. command: what starts Claude Code. run(text): the commands of this account.
export function theEnd({ ready, result, seconds, installed, folder, backup, command, signIn, lang, kept, notes, run, caveman, plannotator }) {
  const { settings, wanted: { sources, waiting } } = ready, missing = missingOf(result, waiting), time = seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
  const things = adds(ready).words('command_', 'skill_', 'hook_', 'line_', 'instructions_', 'setting_', 'rule_'), took = replacedBy(ready);
  if (installed) things.push(t('from', t('plugin_', installed), t('source_', Object.keys(sources).length)));
  const next = [
    ...(signIn ? [] : [[t('close')]]), [t(signIn ? 'inProject' : 'thenInProject'), command], ...(signIn ? [[t('signIn')]] : []), [t('askIt'), t('tutor')], ...(missing ? [[t('forMissing'), run('./install.sh')]] : []),
  ].map(([text, cmd], i) => `${ink.pink(i + 1)}  ${cmd ? fill(text, 33) + bold(ink.cyan(cmd)) : text}`);
  const facts = [
    ...reasons(result, missing).map(text => [t('missing'), text, 'amber']), [t('Added'), things.join(', ')], took.length && [t('replaced'), t('yoursIn', took.join(', '), backup)], kept.length && [t('kept'), kept.join(', ')],
    [t('languages'), t('languagesFact', named(settings.language), named(lang))], plannotator && [t('optional'), t('optionalFact')],
    installed && [t('refuse'), t('onePlugin', ink.cyan(run('claude plugin uninstall <name>')))], [t('undo'), t('allUndo', ink.cyan(run('./install.sh --uninstall')))],
  ].filter(Boolean);
  say(
    '', `  ${ends(`${missing ? ink.amber('!') : ink.green('✓')} ${bold(t('installed', folder) + (missing ? t('without', t('plugin_', missing)) : ''))}`, ink.quiet(time))}`, '',
    ...facts.flatMap(([label, text, name = 'quiet']) => wrap(text, WIDE - 14).map((l, i) => `    ${fill(i ? '' : ink[name](label), 12)}${l}`)), ...(notes.length ? ['', ...told(notes)] : []),
    ...(plain ? [''] : ['', `  ${rule()}`]), `  ${bold(t('now'))}`, ...next.map(l => `  ${l}`), '', ...(caveman ? [`  ${ink.quiet(t('headsUp'))}`, ''] : []),
  );
}

// An update. changed: it did something. canUndo: something that a restore puts back.
export function updated({ ready, result, changed, canUndo, notes, run }) {
  const { actions, settings, differ, wanted: { todo, updates, waiting } } = ready, missing = missingOf(result, waiting);
  const files = verb => [...new Set(actions.filter(a => a.verb === verb).map(a => unit(a.f)))], names = all => (all.length > 5 ? '' : `${t('colon')}${all.join(', ')}`), isIn = p => !result.failed.has(p);
  const some = (key, all) => (all.length ? [t(key, all.length) + names(all)] : []), plugins = todo.filter(isIn), kept = [...differ.keys(), ...settings.kept];
  if (!changed && !missing && !result.failed.size) {
    if (notes.length) say(...told(notes), '');
    return say(`  ${ink.green('✓')} ${bold(t('upToDate'))} ${t('nothing')}`, '', `  ${ink.quiet(t('newer'))} git pull && ${run('./install.sh')}`, '');
  }
  rows([
    ...reasons(result, missing).map(text => [t('missing'), text]),
    [t('updated'), [...files('update'), ...files('replace'), ...settings.updated.map(s => s.split('=')[0]), ...some('plugin_', updates.filter(isIn).map(bare))].join(', ')], [t('removed'), files('remove').join(', ')],
    [t('Added'), [...files('add'), ...some('setting_', settings.added.map(s => s.split('=')[0])), ...some('rule_', Object.values(settings.rules).flat()), ...some('plugin_', plugins.map(bare))].join(', ')],
    [t('kept'), kept.length && t('youChanged', kept.join(', '))], ['', kept.length && t('takeIt', ink.cyan(run(`./install.sh --take ${kept.join(',')}`)))], [t('undo'), canUndo && ink.cyan(run('./install.sh --restore'))],
  ]);
  if (notes.length) say('', ...told(notes));
  if (missing) say('', `  ${ink.amber('!')} ${t('forMissing')} ${ink.cyan(run('./install.sh'))}`, '');
  else finished(t('updateDone'), t('restart'));
}

// left: what only the person has now, from whatIsHere(). plugins: how many went.
export function uninstalled({ actions, settings, plugins, left, backups, notes, run, isDone }) {
  const files = verb => [...new Set(actions.filter(a => a.verb === verb).map(a => unit(a.f)))], gone = files('remove'), of = dir => gone.filter(f => f.startsWith(`${dir}/`)).length;
  const back = [...files('restore'), ...settings.back], n = { command_: of('commands'), skill_: of('skills'), hook_: of('hooks'), line_: of('statusline'), instructions_: of('rules'),
    setting_: settings.keys.filter(key => !key.startsWith('permissions.')).length, rule_: settings.rules, plugin_: plugins };
  rows([
    [t('removed'), Object.entries(n).filter(([, many]) => many).map(([key, many]) => t(key, many)).join(', ')], [t('putBack'), back.length && t('putBackFact', back.length, listed(back))],
    [t('kept'), yours(left).join(', ')], [t('backups'), t('backupsFact', backups)],
  ]);
  if (notes.length) say('', ...told(notes));
  if (isDone) finished(t('removeDone'), t('restart'), later(t('toHaveIt'), run('./install.sh')));
}

// from: the backup it went back to, id: { isFirst: before the first install, isLast, time: when it was made }.
export function restored({ actions, settings, from: { isFirst, isLast, time }, backup, notes, run }) {
  const files = verb => [...new Set(actions.filter(a => a.verb === verb).map(a => unit(a.f)))], keys = settings.keys;
  const when = time && `${time.toLocaleDateString(['en-GB', 'fr-FR'][spoken()], { day: 'numeric', month: 'long' })} ${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`;
  rows([
    [t('backTo'), isFirst ? t('beforeFirst') : isLast ? t('beforeLast', when) : when],
    [t('restored'), [...files('restore'), ...(keys.length ? [`${t('setting_', keys.length)}${t('colon')}${keys.join(', ')}`] : [])].join(', ')], [t('removed'), files('remove').join(', ')],
    ['Plugins', t('pluginsNot')], [t('saved'), t('savedFact', backup)],
  ]);
  if (notes.length) say('', ...told(notes));
  finished(t('restoreDone'), t('restart'), later(t('toUndo'), run('./install.sh --restore')));
}

// Ctrl-C. progress: from follow(), while a first install gets its plugins. command: what finishes another run that stopped.
export function stoppedAt({ progress, command, run }) {
  if (progress) {
    say('', `  ${ink.amber('■')} ${bold(t('stopped', progress.installed(), progress.total))}`, '');
    rows([[t('finish'), ink.cyan(run('./install.sh'))], [t('remove'), ink.cyan(run('./install.sh --uninstall'))]]);
    say('');
  } else if (command) say('', `  ${ink.amber('■')} ${bold(t('stoppedBefore'))} ${t('toFinish')} ${ink.cyan(run(command))}`, '');
  else say('', `  ${t('cancelled')}`, '');
}
