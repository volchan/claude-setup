// The questions of a run in a terminal. The answers become options of install.mjs, which does the rest.
import { createInterface } from 'node:readline';
import { unit, unitsOf } from './files.mjs';
import { languageName, LANGUAGE_SIGNS } from './merge.mjs';
import { alive, band, bold, cut, fill, flow, fold, frame, ink, keys, label, line as inked, PANES, PROSE, say, show, up, wide, wrap, write } from './stage.mjs';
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

// The steps that this person goes through, and the one of now, for the left side of a wide window.
let way = [];
export const goThrough = (...names) => { way = names.filter(Boolean); };
const SIDE = 18, HEIGHT = 16;
// A step in its frame, for show(). rows(width): what is in it. keys: for its bottom edge.
const framed = ({ title, note = '', step, rows, keys: foot }) => (room, width) => {
  const at = way.indexOf(step), side = width >= PANES && at >= 0 ? SIDE : 0, all = ['', ...rows(width - 6 - (side && side + 3))].map(row => ` ${row}`);
  const left = ['', ...way.map((name, i) => ` ${i < at ? ink.green('✓') : i > at ? inked.violet('·') : alive()} ${(i === at ? bold : ink.quiet)(t(name))}`)];
  return frame({ title: label(cut(title, width - wide(note) - 10)), right: ink.quiet(note), side, left, rows: all, foot, width, height: Math.min(room, Math.max(HEIGHT, all.length + 2)) - 2 });
};

// make(): the question as it is now, { step, title, note, facts: [[label, text, note]], options: [{ name, text, more, field }], action, foot, keys, start, on }.
// more and foot: texts under the options, for the one that is chosen or for all.
// The options are real alternatives. A screen with one thing to do has `action` instead, and Enter does it. A letter picks the
// option that starts with it; where an option has a field, letters go into the field. keys: { d: 'details', left: 'back' }: what is
// not a choice. on(place): the highlight moved. Gives { place, text } or { key }.
export async function ask(make) {
  if (!up) return askLines(make);
  let q = make(), place = q.start ?? 0, text = q.options?.find(o => o.field)?.field ?? '';
  const count = q.options?.length ?? 0, at = q.options?.findIndex(o => 'field' in o) ?? -1;
  const list = width => (q.action ? [band(` › ${t('press', q.action)} `)] : q.options.map((o, i) => {
    const size = Math.max(...q.options.map(one => wide(one.name))) + 3, says = 'field' in o ? text || t('typeIt') : o.text ?? '', name = fill(o.name, size);
    if (i === place) return band(fill(cut(`› ${i + 1}  ${name}${says}${'field' in o ? '▏' : ''}`, width), width));
    return cut(`  ${ink.quiet(i + 1)}  ${bold(name)}${ink.quiet(says)}`, width);
  }));
  show((...size) => {
    q = make();
    const facts = q.facts ?? [], more = q.options?.[place].more ?? q.foot ?? [];
    return framed({ ...q, rows: width => [...facts.map(f => fact(f, 16, width)), ...(facts.length ? [''] : []), ...list(width), '', ...more.flatMap(l => short(l, Math.min(PROSE, width))).map(ink.quiet)],
      keys: keyLine(...(count ? [['↑ ↓', t('move')]] : []), ...Object.entries(q.keys ?? {}).map(([key, says]) => [key === 'left' ? '←' : key, t(says)]), ['Ctrl-C', t('cancel')]) })(...size);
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
const fact = ([about, text, note = ''], left, width) => (about === null ? cut(text, width) : `${fill(bold(ink.cyan(about)), left)}${fill(cut(text, width - left - (note && wide(note) + 2)), note && 39)}${note && `  ${ink.quiet(note)}`}`);
// Three rows at most: the step has no place for more.
function short(text, width, most = 3) {
  const all = wrap(text, width);
  return all.length > most ? [...all.slice(0, most - 1), cut(all.slice(most - 1).join(' '), width)] : all;
}

// The same questions as lines, for a screen reader, a small window or a terminal that cannot do more.
async function askLines(make) {
  const q = make(), options = q.options ?? [], first = (q.start ?? 0) + 1, also = Object.entries(q.keys ?? {}).map(([key, says]) => [key === 'left' ? 'b' : key, key, says]);
  const field = options.findIndex(o => 'field' in o), more = also.map(([key, , says]) => `${key}: ${t(says)}`);
  say('', q.title + (q.note ? ` (${q.note})` : ''), ...(q.facts ?? []).map(([label, text, note]) => `  ${label ? `${label}: ` : ''}${text}${note ? ` (${note})` : ''}`),
    ...options.map((o, i) => `  ${i + 1}) ${o.name}${o.field || o.text ? `: ${o.field || o.text}` : ''}`), ...(q.foot ?? []).flatMap(l => wrap(l, flow())).map(l => `  ${l}`));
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

// Rows that may be more than the step holds: the space bar turns the page. rows(width) gives them.
export async function reading(title, rows) {
  if (!up) return say('', title, '', ...rows(flow()).map(row => `  ${row}`));
  let from = 0, size = 1, all = [];
  const rest = () => Math.max(0, all.length - from - size);
  show((room, width) => {
    size = room - 3; all = rows(width - 6);
    return framed({ title, rows: () => all.slice(from, from + size), keys: keyLine(...(rest() ? [[t('space'), t('nextLines', rest())]] : []), [t('enter'), t('goBack')]) })(room, width);
  });
  await keys((key, done) => { if (key === ' ' && rest()) from += size; else if (['enter', 'left', 'd'].includes(key)) done(); });
}
// Rows of [label, text] for `reading`. In the window, which clips, a long word goes on in the next row. As normal text it stays whole.
export const table = rows => width => rows.filter(([, text]) => text).flatMap(([about, text]) => wrap(text, Math.min(PROSE, width - 15)).flatMap(l => (up ? fold(l, width - 15) : [l])).map((l, i) => fill(i ? '' : bold(ink.cyan(about)), 15) + l));

// The name of a language for the person: that of an option, or of settings.json.
export const named = language => ({ en: t('english'), fr: t('french'), english: t('english'), french: t('french') })[language] ?? language;

// The languages. Each has an answer ready, so Enter is enough: the first one that of the system, the next ones follow it.
const NAMES = ['English', 'Français'], given = {};
const LANGUAGES = {
  async texts(note, back, { asked }) {
    const before = spoken();
    const answer = await ask(() => ({ step: 'languages', title: t('tongue'), note: note(), options: NAMES.map(name => ({ name })), start: spoken(), keys: back, on: place => speak(['en', 'fr'][place]), foot: asked.length === 3 ? [t('tongueFoot')] : [] }));
    if (spoken() !== before) delete given.lang, delete given.claude;
    return answer;
  },
  async lang(note, back) {
    const labels = ['thinking, full in, rules, tasks', 'pensée, plein dans, règles, tâches'];
    const answer = await ask(() => ({ step: 'languages', title: t('lineLanguage'), note: note(), options: NAMES.map((name, i) => ({ name, text: labels[i] })), start: given.lang ?? spoken(), keys: back, foot: [t('lineFoot')] }));
    if (!answer.key) given.lang = answer.place;
    return answer;
  },
  async claude(note, back, { theirs }) {
    const known = ['english', 'french'].indexOf(theirs), ready = given.claude ?? (theirs ? { place: known < 0 ? 2 : known, text: known < 0 ? theirs : '' } : { place: spoken(), text: '' });
    const answer = await ask(() => ({ step: 'languages', title: t('claude'), note: theirs ? t('inSettings', theirs) : note(), options: [...NAMES.map(name => ({ name })), { name: t('another'), field: ready.text }], start: ready.place, keys: back, foot: [t('claudeFoot')] }));
    if (!answer.key) given.claude = answer;
    return answer;
  },
};
// asked: which ones, of LANGUAGES. theirs: the one of their settings.json. at: the one to start with.
export async function languages({ asked, theirs, at = 0 }) {
  for (let i = at; i < asked.length;) i += (await LANGUAGES[asked[i]](() => t('of', i + 1, asked.length), i ? { left: 'back' } : undefined, { asked, theirs })).key ? -1 : 1;
  return { lang: ['en', 'fr'][given.lang], claudeLang: given.claude && (['english', 'french'][given.claude.place] ?? languageName(given.claude.text)) };
}

// How many of each an install adds, in words. ready: from prepare().
export function adds({ actions, settings, wanted: { todo } }) {
  const files = unitsOf(actions, 'add'), of = dir => files.filter(f => f.startsWith(`${dir}/`));
  const line = Number(settings.added.includes('statusLine'));
  const n = { command_: of('commands').length, skill_: of('skills').length, hook_: of('hooks').length, theme_: of('themes').length, line_: line, shortLine_: line, instructions_: of('rules').length,
    setting_: settings.added.length, rule_: Object.values(settings.rules).flat().length, plugin_: todo.length };
  return { of, words: (...keys) => keys.filter(key => n[key]).map(key => t(key, n[key])) };
}
export const lineFact = lang => [t('line'), t('lineFact', bold(named(lang)))];
// What the setup is for a new config: { sources, all: whether all its plugins are to install, program: the answer about that of plannotator,
// skills: how many come with it. startup: the file that gets a line for a program that is there already, notice: those that get one that asks
// about new versions }.
export function planOf(ready, { claudeLang, sources, all, program, skills, startup, notice }) {
  const { lang, settings, wanted: { todo } } = ready, { of } = adds(ready), some = [['model=opus', 'Opus'], ['tui=fullscreen', t('fullScreen')]].filter(([name]) => settings.added.includes(name)).map(([, text]) => text);
  return [
    lineFact(lang), [t('setting_', settings.added.length), [t('answersIn', bold(named(claudeLang))), ...some, '…'].join(', ')], [t('instructions'), t('instructionsFact')], [t('safety'), t('safetyFact')],
    [t('skill_', of('skills').length), of('skills').map(f => f.split('/')[1]).join('  ')],
    [t('theme_', of('themes').length), t('themesFact')],
    ...(todo.length ? [[t('plugin_', todo.length), `${t('pluginsFact', t('source_', sources.length))}${all ? `. ${t('cost')}` : ''}`]] : []), ...(program === undefined ? [] : [['Plannotator', program ? t('programPlan', skills) : t('programNot')]]), ...(startup ? [['Plannotator', t('programAddsFact', startup)]] : []), ...(notice ? [[t('newVersions'), t('noticeAdds', notice.join(', '))]] : []),
  ];
}
// What only the person has, in words: from whatIsHere().
export const yours = all => Object.entries(all).map(([what, n]) => ({ commands: t('command_', n), skills: t('skill_', n), hooks: t('hook_', n), themes: t('theme_', n), settings: t('setting_', n), plugins: t('plugin_', n) })[what] ?? (what === 'CLAUDE.md' ? what : `${n} ${what}`));

// Gives merge, choose, replace, separate, or the key. here: from whatIsHere(). canGoBack: there was a question before.
export async function askMenu(ready, here, { folder, backup, canSeparate, canGoBack }) {
  const differ = [...here.files_differ, ...here.settings_differ], n = differ.length, only = yours(here.yours), plugins = ready.wanted.todo.length;
  const { words } = adds(ready), added = [t('mergeAdds', words('command_', 'skill_', 'hook_', 'theme_', 'setting_', 'shortLine_', 'plugin_').join(', '))];
  const options = [
    ['merge', t('mergeText'), [...added, ...(n ? [t('mergeKeeps', n, listed(differ))] : [])]],
    n && ['choose', t('chooseText', n), [t('chooseAdds'), t('chooseSaves', backup)]],
    n && ['replace', t('replaceText', n), [t('replaceAdds', n, listed(differ)), t('replaceSaves', backup)]],
    canSeparate && ['separate', t('separateText'), [t('separateIs'), t('separateKeeps', folder)]],
  ].filter(Boolean).map(([key, text, more]) => ({ key, name: t(key), text, more }));
  const answer = await ask(() => ({
    step: 'yourConfig', title: t('own', folder), note: t('untouched'), options, keys: { d: 'details', ...(canGoBack && { left: 'back' }) },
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
    const rows = diff ? diff().map(l => ({ '-': ink.orange, '+': ink.green })[l[0]]?.(l) ?? ink.quiet(l)) : [ink.quiet(fill(t('yours'), 10)) + ink.orange(yours), ink.quiet(fill(t('ours'), 10)) + ink.green(ours)];
    const more = rows.length - spot;
    const answer = await ask(() => ({
      step: 'yourConfig', title: `${t('of', i + 1, all.length)}   ${what}`, note: diff ? `-  ${t('yours')}     +  ${t('ours')}` : '',
      facts: [...rows.slice(0, spot), ...(more > 0 ? [ink.quiet(t('moreLines', more))] : [])].map(r => [null, r]),
      options: [{ name: t('keepYours') }, { name: t('takeOurs'), text: t('savedFirst') }],
      foot: [t(i === all.length - 1 ? 'lastOne' : 'enterKeeps')], keys: { ...(more > 0 && { d: 'allOfIt' }), ...(i && { left: 'back' }) },
    }));
    if (answer.key === 'd') await reading(what, width => rows.map(r => cut(r, width)));
    else if (answer.key) i--;
    else { taken.set(name, answer.place === 1); i++; }
  }
  return [...taken].filter(([, takes]) => takes).map(([name]) => name);
}

// What a second account is. plugins: how many it gets. signedIn: it was used before.
export const aboutAccount = (name, { plugins, signedIn }) => [[t('folder'), `~/.claude-${name}`], [t('command'), `claude-${name}`], ...(signedIn ? [] : [[t('login'), t('loginFact')]]), ...(plugins ? [['Plugins', t('morePlugins', plugins, t('cost'))]] : [])];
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
  show(framed({ title: t('second'), step: 'yourConfig', keys: keyLine(['a-z', t('typeName')], [t('enter'), t('create')], ['Ctrl-C', t('cancel')]), rows: width => [
    ink.quiet(cut(t('secondNote', folder), width)), '', `${fill(ink.quiet(t('name')), 7)}${name ? bold(name) : ink.quiet('work')}${inked.pink('▏')}`, '',
    ...(why ? wrap(why, width).map(l => bold(ink.orange(l))) : aboutAccount(name || 'work', { plugins }).map(f => fact(f, 12, width)))] }));
  return keys((key, done) => {
    if (key === 'enter') { if (!why) done(name || 'work'); return; }
    const next = edit(name, key.toLowerCase(), /\S/, 24);
    if (next !== name) { name = next; why = refuse(name || 'work'); }
  });
}

// A yes or no. wants: the answer it had before. screen(): { title, facts, yes, no }.
const askYesOrNo = ({ wants, canGoBack }, step, screen) => ask(() => {
  const { title, facts, yes, no } = screen();
  return { step, title, facts, start: wants === false ? 1 : 0, keys: canGoBack && { left: 'back' }, options: [{ name: t('yes'), text: yes }, { name: t('no'), text: no }] };
});
const addsLine = startup => [t('programAdds'), t('programAddsFact', startup)];
// Whether to install the program that the plugin of plannotator needs.
// skills: how many come with it, and callable: how many of them Claude can start. startup: the file that gets a line for the PATH, if any.
export const askProgram = ({ release, folder, startup, skills, callable, ...answer }) => askYesOrNo(answer, 'plannotator', () => ({
  title: t('programTitle'), yes: t('programYes'), no: t('programNo'),
  facts: [[null, t('programWhy')], [t('programRuns'), t('programRunsFact', release)], [t('programSize'), t('programSizeFact')], [t('programFolder'), process.platform === 'win32' ? t('programPath', folder) : folder], ...(startup ? [addsLine(startup)] : []), [t('programBrings'), t('programBringsFact', skills, callable)], [t('programSends'), t('programSendsFact')]],
}));
// The program is there, in a folder that is not on the PATH: whether to add the line for it.
export const askPathLine = ({ folder, startup, ...answer }) => askYesOrNo(answer, 'plannotator', () => ({
  title: t('pathTitle'), yes: t('pathYes'), no: t('pathNo'), facts: [[null, t('pathWhy', folder)], addsLine(startup)],
}));
// Whether a terminal that opens asks about a new version. files: the startup files that get a line for it.
export const askNotice = ({ files, ...answer }) => askYesOrNo(answer, 'newVersions', () => ({
  title: t('noticeTitle'), yes: t('pathYes'), no: t('noticeNo'),
  facts: [[t('noticeAsks'), t('noticeAsksFact')], [t('noticeWhen'), t('noticeWhenFact')], [t('programSends'), t('noticeSendsFact')], ...(files.length === 1 && wide(files[0]) < 40 ? [[t('programAdds'), t('noticeAdds', files[0])]] : [[t('programAdds'), t('noticeAddsTo', files.length)], ...files.map(f => [null, f])])],
}));

// What an update changes, in one row: names when they fit in `room` columns, else how many of each kind. files: from unitsOf(). more: [[what,
// names]]. counts: [[what, how many]], for what has no short name.
const ROOM = 54, KINDS = { commands: 'command_', skills: 'skill_', hooks: 'hook_', themes: 'theme_', rules: 'instructions_' };
function inWords(room, files, more, counts = []) {
  const kindOf = f => (unit(f) === f ? KINDS[f.split('/')[0]] : undefined), counted = counts.filter(([, n]) => n).map(([what, n]) => t(what, n));
  const names = [...files, ...more.flatMap(([, all]) => all), ...counted].join(', ');
  if (wide(names) <= room) return names;
  const kinds = [...Object.values(KINDS).map(kind => [kind, files.filter(f => kindOf(f) === kind)]), ...more].filter(([, all]) => all.length);
  // A number stays next to what it counts.
  return [...files.filter(f => !kindOf(f)), ...[...kinds.map(([what, all]) => t(what, all.length)), ...counted].map(one => one.replaceAll(' ', '\u00a0'))].join(', ');
}
// The top level keys of settings.json that change with nothing to name, such as a hook that was there twice.
export const unnamed = ({ changed, added, updated, gone, removed, rules, keys: all }) => (changed && ![added, updated, gone, removed, ...Object.values(rules)].some(list => list.length) ? all : []);
// What an install or an update changes, as rows for askChanges() and for the end of a dry run. ready: from prepare(). actions: all the
// files that change. from, to: the versions.
export function changesOf({ updating, settings, differ, wanted: { todo, updates, moves } }, { actions, from, to }, room = ROOM) {
  const files = verb => unitsOf(actions, verb, differ), bare = list => list.map(p => p.replace(/@.*/, ''));
  return [
    [t('version'), !updating && !from ? t('versionFirst', to) : !from ? t('versionOld', to) : from === to ? t('versionSame', to) : t('versionNew', from, to)],
    [t('Added'), inWords(room, files('add'), [['setting_', settings.added], ['plugin_', bare(todo)]], [['rule_', Object.values(settings.rules).flat().length]])],
    [t('updated'), inWords(room, files('update'), [['setting_', [...settings.updated, ...unnamed(settings)]], ['plugin_', bare(updates)]], [['source_', updates.length ? 0 : moves.length]])],
    [t('replaced'), inWords(room, files('replace'), [])], [t('removed'), inWords(room, files('remove'), [['setting_', settings.gone]], [['rule_', settings.removed.length]])],
    [t('kept'), [...differ.keys(), ...settings.differ].join(', ')],
  ];
}
// What to know about these changes, under them. needs: what the plugins that wait need.
export function aboutChanges({ settings, differ, wanted: { waiting } }, needs) {
  const groups = [...differ.keys()].filter(name => name.endsWith('/'));
  return [...(waiting.length ? [t('waits', waiting.length, needs)] : []), ...(groups.length ? [t('together', listed(groups))] : []), ...(differ.size + settings.differ.length ? [t('keptWhy')] : [])];
}
// What a run is about to change, before it does. facts(room): [[label, text]]. goes: the name of the choice that goes on, none in a dry run.
// Gives go, quit or d.
export async function askChanges({ title, facts, foot, goes }) {
  const choices = goes ? { options: [{ name: goes, text: t('savesFirst') }, { name: t('quit'), text: t('writesNothing') }] } : { action: t('close') };
  const answer = ask(() => {
    const room = up ? flow() - 22 : ROOM, all = facts(room).filter(([, text]) => text);
    // In the lowest window, 11 rows leave a place for the choices.
    const cutAt = most => all.flatMap(([about, text]) => short(text, room, most).map((row, i) => [i ? '' : about, row]));
    return { title, note: t(goes ? 'untouched' : 'dryRun'), foot, keys: { d: 'details' }, ...choices, facts: up ? [3, 2].map(cutAt).find(rows => rows.length <= 11) ?? cutAt(1) : all };
  });
  const { key, place } = await answer.catch(e => { if (e instanceof Cancelled) return { key: 'quit' }; throw e; });
  return key ?? (goes && place === 0 ? 'go' : 'quit');
}

// This config lacks the setup and the accounts in these folders have it. Says whether to update those, and not to install here.
export async function askUpdate(folder, folders) {
  const all = folders.join(', ');
  return (await ask(() => ({
    title: t('elsewhere', folders.length), facts: [[t('isIn'), all], [t('notIn'), folder]],
    options: [{ name: t('update'), text: t('updateText', all, folder) }, { name: t('installHere'), text: t('installHereText', folder) }],
  }))).place === 0;
}
