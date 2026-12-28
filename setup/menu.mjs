// The questions of a first install in a terminal. The answers become options of install.mjs, which does the rest.
import { createInterface } from 'node:readline';
import { unit } from './files.mjs';
import { languageName, LANGUAGE_SIGNS } from './merge.mjs';
import { bold, cut, ends, fill, ink, keys, say, show, up, WIDE, wide, wrap, write } from './stage.mjs';
import { listed, speak, spoken, t } from './texts.mjs';

export class Cancelled extends Error {}

// One reader for all the questions: one each would lose what was typed ahead.
let reader, lines;
export function stopAsking() { reader?.close(); reader = undefined; }
async function line(question) {
  if (!reader) {
    // Without readline's own terminal mode, Ctrl-C stays a signal.
    reader = createInterface({ input: process.stdin, terminal: false });
    lines = reader[Symbol.asyncIterator]();
  }
  write(question);
  const { value, done } = await lines.next();
  if (done) say('');
  if (done || /^\s*q\s*$/i.test(value)) throw new Cancelled();
  return value.trim().normalize('NFC');
}

// make(): the question as it is now, { title, note, facts: [[label, text, note]], options: [{ name, text, more, field }], action, foot, keys, start, on }.
// The options are real alternatives. A screen with one thing to do has `action` instead, and Enter does it. A letter picks the
// option that starts with it; where an option has a field, letters go into the field. keys: { d: 'details', left: 'back' }: what is
// not a choice. on(place): the highlight moved. Gives { place, text } or { key }.
export async function ask(make) {
  if (!up) return askLines(make);
  let q = make(), place = q.start ?? 0, text = q.options?.find(o => o.field)?.field ?? '';
  const count = q.options?.length ?? 0, at = q.options?.findIndex(o => 'field' in o) ?? -1;
  const list = () => (q.action ? [ink.pink(`› ${bold(t('press', q.action))}`)] : q.options.map((o, i) => {
    const on = i === place, size = Math.max(...q.options.map(one => wide(one.name))) + 3;
    const says = 'field' in o ? (text ? bold(text) : ink.quiet(t('typeIt'))) + (on ? ink.pink('▏') : '') : on ? o.text ?? '' : ink.quiet(o.text ?? '');
    return `${on ? ink.pink('›') : ' '} ${on ? ink.pink(bold(i + 1)) : ink.quiet(i + 1)}  ${fill(on ? ink.pink(bold(o.name)) : o.name, size)}${says}`;
  }));
  show(() => {
    q = make();
    const facts = q.facts ?? [], more = q.options?.[place].more ?? q.foot ?? [];
    return [ends(bold(q.title), ink.quiet(q.note ?? '')), '', ...facts.map(f => fact(f, 16)), ...(facts.length ? [''] : []), ...list(), '', ...more.map(l => ink.quiet(l)), ...(more.length ? [''] : []),
      keyLine(...(count ? [['↑ ↓', t('move')]] : []), ...Object.entries(q.keys ?? {}).map(([key, says]) => [key === 'left' ? '←' : key, t(says)]), ['Ctrl-C', t('cancel')])];
  });
  return keys((key, done) => {
    const n = Number(key), before = place;
    if (key === 'enter') { if (place !== at || text.trim()) done({ place, text: text.trim() }); }
    else if ((q.keys?.[key] && at < 0) || (key === 'left' && q.keys?.left)) done({ key });
    else if (key === 'up' && count) place = (place + count - 1) % count;
    else if (key === 'down' && count) place = (place + 1) % count;
    else if (n >= 1 && n <= count) place = n - 1;
    else if (at >= 0) { const next = edit(text, key, LANGUAGE_SIGNS, 30); if (next !== text) { text = next; place = at; } }
    else if (key === 'q') throw new Cancelled();
    else { const i = q.options?.findIndex(o => o.name[0].toLowerCase() === key.toLowerCase()) ?? -1; if (i >= 0) place = i; }
    if (place !== before) q.on?.(place);
  });
}
// A text after one more key.
const edit = (text, key, allowed, most) => {
  if (key === 'delete') return [...text].slice(0, -1).join('');
  return [...key].length === 1 && allowed.test(key) && [...text].length < most ? text + key : text;
};
// The keys of the last line: [key, what it does].
const keyLine = (...all) => all.map(([key, says]) => `${bold(key)} ${ink.quiet(says)}`).join(ink.quiet('  ·  '));
// Without a label it starts at the left. Nothing is wider than the step.
const fact = ([label, text, note = ''], left) => ends(cut((label === null ? '' : fill(ink.cyan(label), left)) + text, WIDE - wide(note)), ink.quiet(note));

// The same questions as lines, for a screen reader, a small window or a terminal that cannot do more.
async function askLines(make) {
  const q = make(), options = q.options ?? [], first = (q.start ?? 0) + 1, also = Object.entries(q.keys ?? {}).map(([key, says]) => [key === 'left' ? 'b' : key, key, says]);
  const field = options.findIndex(o => 'field' in o), more = also.map(([key, , says]) => `${key}: ${t(says)}`);
  say('', q.title + (q.note ? ` (${q.note})` : ''), ...(q.facts ?? []).map(([label, text, note]) => `  ${label ? `${label}: ` : ''}${text}${note ? ` (${note})` : ''}`),
    ...options.map((o, i) => `  ${i + 1}) ${o.name}${o.field || o.text ? `: ${o.field || o.text}` : ''}`), ...(q.foot ?? []).map(l => `  ${l}`));
  for (;;) {
    const typed = await line(`${q.action ? t('press', q.action) : t('choice', first)} (${[...more, `q: ${t('cancel')}`].join(', ')}): `), given = typed.toLowerCase(), key = also.find(([one]) => one === given);
    if (key) return { key: key[1] };
    if (q.action) { if (!given) return {}; continue; }
    const place = given === '' || Number(given) ? (Number(given) || first) - 1 : options.findIndex(o => o.name.toLowerCase().startsWith(given)), one = options[place];
    if (place < 0 && field >= 0) return { place: field, text: typed };
    if (!one) continue;
    q.on?.(place);
    const text = 'field' in one ? (given === '' && one.field) || (await line(`${t('typeIt')}: `)) : '';
    if (!('field' in one) || text) return { place, text };
  }
}

// Rows that may be more than the step holds: the space bar turns the page.
export async function reading(title, all) {
  if (!up) return say('', title, '', ...all.map(r => `  ${r}`));
  let from = 0, size = 1;
  const rest = () => Math.max(0, all.length - from - size);
  show(room => {
    size = room - 5;
    return [bold(title), '', ...all.slice(from, from + size), '', keyLine(...(rest() ? [[t('space'), t('nextLines', rest())]] : []), [t('enter'), t('goBack')])];
  });
  await keys((key, done) => { if (key === ' ' && rest()) from += size; else if (['enter', 'left', 'd'].includes(key)) done(); });
}
// Rows of [label, text] for `reading`.
export const table = rows => rows.filter(([, text]) => text).flatMap(([label, text]) => wrap(text, WIDE - 15).map((l, i) => fill(i ? '' : ink.cyan(label), 15) + l));

// The name of a language for the person: that of an option, or of settings.json.
export const named = language => ({ en: t('english'), fr: t('french'), english: t('english'), french: t('french') })[language] ?? language;

// The languages. Each has an answer ready, so Enter is enough: the first one that of the system, the next ones follow it.
const NAMES = ['English', 'Français'], given = {};
const LANGUAGES = {
  async texts(note, back, { asked }) {
    const before = spoken();
    const answer = await ask(() => ({ title: t('tongue'), note: note(), options: NAMES.map(name => ({ name })), start: spoken(), keys: back, on: place => speak(['en', 'fr'][place]), foot: asked.length === 3 ? [t('tongueFoot')] : [] }));
    if (spoken() !== before) delete given.lang, delete given.claude;
    return answer;
  },
  async lang(note, back) {
    const labels = ['thinking, full in, rules, tasks', 'pensée, plein dans, règles, tâches'];
    const answer = await ask(() => ({ title: t('lineLanguage'), note: note(), options: NAMES.map((name, i) => ({ name, text: labels[i] })), start: given.lang ?? spoken(), keys: back, foot: [t('lineFoot')] }));
    if (!answer.key) given.lang = answer.place;
    return answer;
  },
  async claude(note, back, { theirs }) {
    const known = ['english', 'french'].indexOf(theirs), ready = given.claude ?? (theirs ? { place: known < 0 ? 2 : known, text: known < 0 ? theirs : '' } : { place: spoken(), text: '' });
    const answer = await ask(() => ({ title: t('claude'), note: theirs ? t('inSettings', theirs) : note(), options: [...NAMES.map(name => ({ name })), { name: t('another'), field: ready.text }], start: ready.place, keys: back, foot: wrap(t('claudeFoot'), WIDE) }));
    if (!answer.key) given.claude = answer;
    return answer;
  },
};
// asked: which ones, of LANGUAGES. theirs: the one of their settings.json. first: the one without a way back. at, end: those of now.
export async function languages({ asked, theirs, first = 0, at = first, end = asked.length }) {
  for (let i = at; i < end;) i += (await LANGUAGES[asked[i]](() => t('of', i + 1, asked.length), i > first ? { left: 'back' } : undefined, { asked, theirs })).key ? -1 : 1;
  return { lang: ['en', 'fr'][given.lang], claudeLang: given.claude && (['english', 'french'][given.claude.place] ?? languageName(given.claude.text)) };
}

// How many of each an install adds, in words. ready: from prepare().
export function adds({ actions, settings, wanted: { todo } }) {
  const files = [...new Set(actions.filter(a => a.verb === 'add').map(a => unit(a.f)))], of = dir => files.filter(f => f.startsWith(`${dir}/`));
  const line = Number(settings.added.includes('statusLine'));
  const n = { command_: of('commands').length, skill_: of('skills').length, hook_: of('hooks').length, line_: line, shortLine_: line, instructions_: of('rules').length,
    setting_: settings.added.length, rule_: Object.values(settings.rules).flat().length, plugin_: todo.length };
  return { of, words: (...keys) => keys.filter(key => n[key]).map(key => t(key, n[key])) };
}
export const lineFact = lang => [t('line'), t('lineFact', bold(named(lang)))];
// What the setup is for a new config: { sources, all: whether all its plugins are to install }.
export function planOf(ready, { claudeLang, sources, all }) {
  const { lang, settings, wanted: { todo } } = ready, { of } = adds(ready), some = [['model=opus', 'Opus'], ['tui=fullscreen', t('fullScreen')]].filter(([name]) => settings.added.includes(name)).map(([, text]) => text);
  return [
    lineFact(lang), [t('setting_', settings.added.length), [t('answersIn', bold(named(claudeLang))), ...some, '…'].join(', ')], [t('instructions'), t('instructionsFact')], [t('safety'), t('safetyFact')],
    [t('command_', of('commands').length), of('commands').map(f => `/${f.slice('commands/'.length, -'.md'.length)}`).join('  ')], [t('skill_', of('skills').length), of('skills').map(f => f.split('/')[1]).join('  ')],
    ...(todo.length ? [[t('plugin_', todo.length), `${t('pluginsFact', t('source_', sources.length))}${all ? `. ${t('cost')}` : ''}`]] : []),
  ];
}
// What only the person has, in words: from whatIsHere().
export const yours = all => Object.entries(all).map(([what, n]) => ({ commands: t('command_', n), skills: t('skill_', n), hooks: t('hook_', n), settings: t('setting_', n), plugins: t('plugin_', n) })[what] ?? (what === 'CLAUDE.md' ? what : `${n} ${what}`));

// The step has no place for more.
function twoLines(text) {
  const [first, ...rest] = wrap(text, WIDE);
  return rest.length ? [first, cut(rest.join(' '), WIDE)] : [first];
}
// Gives merge, choose, replace, separate, or the key. here: from whatIsHere(). canGoBack: there was a question before.
export async function askMenu(ready, here, { folder, backup, canSeparate, canGoBack }) {
  const differ = [...here.files_differ, ...here.settings_differ], n = differ.length, only = yours(here.yours), plugins = ready.wanted.todo.length;
  const { words } = adds(ready), added = [t('mergeAdds', words('command_', 'skill_', 'hook_', 'setting_', 'shortLine_', 'plugin_').join(', '))], lines = (...all) => all.flatMap(twoLines);
  const options = [
    ['merge', t('mergeText'), [...added, ...(n ? [t('mergeKeeps', n, listed(differ))] : [])]],
    n && ['choose', t('chooseText', n), [t('chooseAdds'), t('chooseSaves', backup)]],
    n && ['replace', t('replaceText', n), [t('replaceAdds', n, listed(differ)), t('replaceSaves', backup)]],
    canSeparate && ['separate', t('separateText'), [t('separateIs'), t('separateKeeps', folder)]],
  ].filter(Boolean).map(([key, text, more]) => ({ key, name: t(key), text, more: lines(...more) }));
  const answer = await ask(() => ({
    title: t('own', folder), note: t('untouched'), options, keys: { d: 'details', ...(canGoBack && { left: 'back' }) },
    facts: [...(only.length ? [[t('onlyYours'), only.join(', '), t('stays')]] : []), ...(n ? [[t('both'), differ.join(', '), t('difference_', n)]] : []),
      [t('new'), [t('newFact', bold(named(ready.lang))), ...(plugins ? [t('plugin_', plugins)] : []), '…'].join(', '), t('added')]],
  }));
  return answer.key ?? options[answer.place].key;
}

// One difference at a time, with yours and ours in view. Gives the names to take. differences(): from the answers so far, those to
// go through, { name, yours, ours, diff }: two values, or the lines of diff().
export async function choose(differences) {
  const taken = new Map();
  for (let i = 0, all; (all = differences(taken))[i];) {
    const { name, yours, ours, diff } = all[i], what = diff ? name : t('theSetting', name), spot = 6;
    const rows = diff ? diff().map(l => ({ '-': ink.orange, '+': ink.green })[l[0]]?.(cut(l, WIDE)) ?? ink.quiet(cut(l, WIDE))) : [ink.quiet(fill(t('yours'), 10)) + ink.orange(yours), ink.quiet(fill(t('ours'), 10)) + ink.green(ours)];
    const more = rows.length - spot;
    const answer = await ask(() => ({
      title: `${t('of', i + 1, all.length)}   ${what}`, note: diff ? `-  ${t('yours')}     +  ${t('ours')}` : '',
      facts: [...rows.slice(0, spot), ...(more > 0 ? [ink.quiet(t('moreLines', more))] : [])].map(r => [null, r]),
      options: [{ name: t('keepYours') }, { name: t('takeOurs'), text: t('savedFirst') }],
      foot: [t(i === all.length - 1 ? 'lastOne' : 'enterKeeps')], keys: { ...(more > 0 && { d: 'allOfIt' }), ...(i && { left: 'back' }) },
    }));
    if (answer.key === 'd') await reading(what, rows);
    else if (answer.key) i--;
    else { taken.set(name, answer.place === 1); i++; }
  }
  return [...taken].filter(([, takes]) => takes).map(([name]) => name);
}

// What a second account is. plugins: how many it gets. signedIn: it was used before.
export const aboutAccount = (name, { plugins, signedIn }) => [[t('folder'), `~/.claude-${name}`], [t('command'), `claude-${name}`, t('shell')], ...(signedIn ? [] : [[t('login'), t('loginFact')]]), ...(plugins ? [['Plugins', t('morePlugins', plugins, t('cost'))]] : [])];
// The name of a second account. refuse(name): why it cannot be used, or nothing.
export async function askName(refuse, { folder, plugins }) {
  if (!up) {
    say('', t('second'), `  ${t('secondNote', folder)}`);
    for (;;) {
      const name = (await line(`${t('nameLine')}: `)).toLowerCase() || 'work', why = refuse(name);
      if (!why) return name;
      say(`  ${why}`);
    }
  }
  let name = '', why = refuse('work');
  show(() => [bold(t('second')), ink.quiet(t('secondNote', folder)), '', `${fill(ink.quiet(t('name')), 7)}${name ? bold(name) : ink.quiet('work')}${ink.pink('▏')}`, '',
    ...(why ? [ink.orange(cut(why, WIDE))] : aboutAccount(name || 'work', { plugins }).map(f => fact(f, 12))), '', keyLine(['a-z', t('typeName')], [t('enter'), t('create')], ['Ctrl-C', t('cancel')])]);
  return keys((key, done) => {
    if (key === 'enter') { if (!why) done(name || 'work'); return; }
    const next = edit(name, key.toLowerCase(), /\S/, 24);
    if (next !== name) { name = next; why = refuse(name || 'work'); }
  });
}

// This config lacks the setup and the accounts in these folders have it. Says whether to update those, and not to install here.
export async function askUpdate(folder, folders) {
  const all = folders.join(', ');
  return (await ask(() => ({
    title: t('elsewhere', folders.length), facts: [[t('isIn'), all], [t('notIn'), folder, t('untouched')]],
    options: [{ name: t('update'), text: t('updateText', all, folder) }, { name: t('installHere'), text: t('installHereText', folder) }],
  }))).place === 0;
}
