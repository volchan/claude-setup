// The questions of a first install in a terminal. The answers become options of install.mjs, which does the rest.
// All of it goes to stderr: the questions still show when the output goes to a file.
import { createInterface } from 'node:readline';
import { unit } from './files.mjs';
import { simpleValue } from './merge.mjs';

export class Cancelled extends Error {}
export const CANCELLED = 'Cancelled: nothing was written.';
const say = (text = '') => process.stderr.write(`${text}\n`);

// One reader for all the questions: one each would lose what was typed ahead.
let input, lines;
export const asking = () => !!input;
export function stopAsking() { input?.close(); input = undefined; }
async function answer(question) {
  if (!input) {
    // Without readline's own terminal mode, Ctrl-C stays a signal.
    input = createInterface({ input: process.stdin, terminal: false });
    lines = input[Symbol.asyncIterator]();
  }
  process.stderr.write(question);
  const { value, done } = await lines.next();
  if (done) throw new Cancelled(`\n${CANCELLED}`);
  if (/^\s*q\s*$/i.test(value)) throw new Cancelled(CANCELLED);
  return value.trim();
}
// Asks again until the answer is one of these. Nothing is the first one.
async function ask(question, answers) {
  for (;;) {
    const given = (await answer(question)).toLowerCase() || answers[0];
    if (answers.includes(given)) return given;
  }
}
export const askLanguage = () => ask('Status line language [en/fr] (en): ', ['en', 'fr']);
// details: for showPlugins, on demand.
export async function confirm(question, details) {
  const more = details.sources.length + details.said.length > 0;
  let given;
  while ((given = await ask(`${question} [Y/n${more ? ', d: details of the plugins' : ''}] `, ['y', 'yes', 'n', 'no', ...(more ? ['d'] : [])])) === 'd') showPlugins(details);
  if (given[0] === 'n') throw new Cancelled(CANCELLED);
}
// refuse(name): why this name cannot be used, or nothing.
export async function askName(refuse) {
  for (;;) {
    const name = await answer('Name for this account (a-z, 0-9, - and _, for example: work): '), why = refuse(name);
    if (!why) return name;
    say(`  ${why}`);
  }
}

const count = (n, what) => `${n} ${n === 1 ? what.replace(/s$/, '') : what}`;
function wrap(text, width) {
  const all = [''];
  for (const item of text.split(/(?<=,) /)) {
    const line = all[all.length - 1];
    if (line && line.length + 1 + item.length > width) all.push(item);
    else all[all.length - 1] = line ? `${line} ${item}` : item;
  }
  return all;
}
// Rows of [label, text, note], in 79 columns.
function table(rows) {
  const left = Math.max(...rows.map(([label]) => label.length)) + 4;
  const wide = Math.min(39, Math.max(...rows.map(([, text, note]) => (note ? text.length : 0))));
  say();
  for (const [label, text, note] of rows) {
    wrap(text, note ? wide : 79 - left).forEach((line, i) => say((i ? '' : `  ${label}`).padEnd(left) + (note && !i ? `${line.padEnd(wide)}  ${note}` : line)));
  }
  say();
}

// Their names, by source. sources: from pluginSources. said: what the installer says of them.
function showPlugins({ sources, said }) {
  if (sources.length) say('\nPlugins are code from other people that runs on your machine. Where a commit\nshows, this setup reviewed it:');
  table(sources.map(({ from, commit, isTheirs, plugins }) => [from, `${isTheirs ? 'your own source' : commit?.slice(0, 7) ?? 'follows its source'}: ${plugins.join(', ')}`]));
  said.forEach(l => say(l));
}

const refused = ({ deny }) => `the usual ways of reading ${deny.join(', ')}`;
// files: those to add. settings: the lines name=value of those to add. rules: the permission rules to add. plugins: how many.
export function showNew(folder, { files, settings, rules, plugins }) {
  const of = dir => files.filter(f => f.startsWith(`${dir}/`)), skills = new Set(of('skills').map(f => f.split('/')[1])).size;
  const adds = [of('rules').length && 'global instructions', of('commands').length && count(of('commands').length, 'commands'), skills && count(skills, 'skills'),
    of('hooks').length && count(of('hooks').length, 'hooks'), of('statusline').length && 'the status line'].filter(Boolean);
  const some = settings.filter(s => /^(model|theme)=/.test(s)).map(s => s.replace('=', ': '));
  say(`Volchan code → ${folder}\nNo Claude Code config here yet.`);
  table([['add', adds.join(', ')], ['settings', count(settings.length, 'settings') + (some.length ? ` (${[...some, '…'].join(', ')})` : '')], ['asks before', `${rules.ask[0]}, … (${count(rules.ask.length, 'rules')})`], ['refuses', refused(rules)], ['plugins', plugins]]);
}
export function showAccount(folder, { command, signedIn, plugins }) {
  table([['folder', folder], ['command', command, 'your shell files are not changed'],
    ['login', signedIn ? 'as before' : `the first ${command} asks you to sign in`], ['plugins', plugins]]);
}

// This config lacks the setup and the accounts in these folders have it. Says whether to update those, and not to install here.
export async function askUpdate(folder, folders) {
  const one = folders.length === 1;
  say(`Volchan code → ${folder}\nThis setup is not in this config, but in ${one ? 'another account' : `${folders.length} other accounts`} of yours.`);
  table([[one ? 'account' : 'accounts', folders.join(', ')]]);
  say(`  1) Update   ${one ? 'update that account' : 'update those accounts'}, leave this config alone   (recommended)`);
  say('  2) Install  install in this config too\n  q) Cancel');
  return await ask('Choice [1]: ', ['1', '2']) === '1';
}

// What this setup has for a setting, without the paths of this machine.
const offered = name => (name === 'statusLine' ? 'the framed one in statusline/' : simpleValue(name));
// What each choice of the menu changes. actions: { verb, f } of the files. settings: those added, updated and removed by a merge.
export function showDetails({ files_differ: files, settings_differ: differ }, { actions, settings, plugins, details, others }) {
  const list = names => [...new Set(names)].join(', '), named = verb => list(actions.filter(a => a.verb === verb).map(a => unit(a.f)));
  const rows = all => table(all.filter(([, text]) => text));
  say('\nMerge keeps everything of yours, and adds:');
  rows([['files', named('add') || 'none'], ['settings', list(settings.added) || 'none'], ['asks before', list(settings.rules.ask)], ['refuses', settings.rules.deny.length && refused(settings.rules)], ['plugins', plugins], ['also', list(others)],
    ['updates', list([named('update'), ...settings.updated].filter(Boolean))], ['removes', list([named('remove'), ...settings.removed].filter(Boolean))]]);
  showPlugins(details);
  if (!files.length && !differ.length) return;
  say("Choose does the same, and asks for each of these: yours or the setup's?");
  rows([['files', list(files)], ['settings', list(differ.map(name => name + (offered(name) === undefined ? '' : ` (the setup's: ${offered(name)})`)))]]);
  say("Replace does the same, and takes the setup's version of these, after a backup.\n");
}

// Gives merge, choose, replace, separate or details. here: what --doctor says. plugins: how many are missing and from whom, or nothing.
export async function askMenu(folder, { files_differ: files, settings_differ: settings, yours }, canSeparate, plugins) {
  const n = files.length + settings.length, one = n === 1;
  const theirs = Object.entries(yours).map(([what, many]) => (what === 'CLAUDE.md' ? what : count(many, what)));
  say(`Volchan code → ${folder}\nYou already have a Claude Code config here. Nothing has been changed yet.`);
  table([
    theirs.length && ['yours only', theirs.join(', '), 'never touched'],
    files.length && ['on both sides', files.join(', '), `(${files.length})`],
    settings.length && ['settings that differ', settings.join(', '), `(${settings.length})`],
    !theirs.length && !n && ['differences', 'none'],
    plugins && ['plugins', plugins],
  ].filter(Boolean));
  const choices = [
    ['Merge', 'add what is missing, keep everything of yours   (recommended)'],
    n && ['Choose', one ? 'decide about this difference' : `go through the ${n} differences one by one`],
    n && ['Replace', one ? "take the setup's version of it; yours is saved first" : `take the setup's version of those ${n}; yours are saved first`],
    canSeparate && ['Separate', 'leave this config alone, install in a second account'],
    ['Details', 'list what each choice changes, write nothing'],
  ].filter(Boolean);
  choices.forEach(([name, text], i) => say(`  ${i + 1}) ${name.padEnd(8)}  ${text}`));
  say('  q) Cancel');
  return choices[await ask('Choice [1]: ', choices.map((_, i) => `${i + 1}`)) - 1][0].toLowerCase();
}

// Gives the names to take. showDifference(name): prints that of a file.
export async function choose({ files_differ: files, settings_differ: settings }, showDifference) {
  const all = [...files, ...settings], take = [];
  for (const [i, name] of all.entries()) {
    // Without the script of this setup, its line in settings.json has nothing to run.
    if (name === 'statusLine' && files.includes('statusline/') && !take.includes('statusline/')) continue;
    const isFile = i < files.length, value = isFile ? undefined : offered(name);
    say(`\n${i + 1}/${all.length}  ${isFile ? name : `the setting ${name}`}${name.endsWith('/') ? ', its files go together' : ''}${value === undefined ? '' : ` (the setup's: ${value})`}`);
    let given;
    do {
      given = await ask(`     [k]eep yours, [t]ake the setup's${isFile ? ', show the [d]ifference' : ''} (k): `, ['k', 't', ...(isFile ? ['d'] : [])]);
      if (given === 'd') showDifference(name);
    } while (given === 'd');
    if (given === 't') take.push(name);
  }
  say();
  return take;
}
