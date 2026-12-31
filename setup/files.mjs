// Which files this setup adds, updates, keeps or removes in the Claude dir, and the record of what it put there.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Action, hasHerdr, home as userHome, ID, literal, OLD_ID, slash } from './merge.mjs';
import { isSkill } from './plannotator.mjs';

const setup = path.dirname(fileURLToPath(import.meta.url)), win = process.platform === 'win32';
const home = slash(path.join(setup, '../home'));
// Hashes of every version shipped before the manifest existed, to recognise those installs, and of the rules under their old name:
// an older copy of this setup can write them again, in its own record. The list is complete: what came later is in the manifest.
const known = new Map(Object.entries(JSON.parse(fs.readFileSync(path.join(setup, 'known-files.json'), 'utf8'))));
// The rtk guide, which this setup no longer ships, moved there from RTK.md with the same text.
for (const id of [ID, OLD_ID]) known.set(`rules/${id}-rtk.md`, known.get('RTK.md'));
const LANG = 'statusline/lang', RULES = `rules/${ID}.md`, OLD_RULES = `rules/${OLD_ID}.md`;
const oldName = f => (f === RULES ? OLD_RULES : undefined), renamed = new Map([[OLD_RULES, RULES]]);
// The skill create-orchestrator is now create-team. Who had it keeps the old name, with a SKILL.md that leads to the new one.
const SKILL = 'skills/create-team/', OLD_SKILL = 'skills/create-orchestrator/';
// What it shipped under the old name, beside the files in known-files.json: without these names, an uninstall could only list them.
const OLD_SKILL_FILES = ['references/custom-folder.md', 'references/task-runner.md', 'references/update-team.md', 'templates/role-developer.md',
  'templates/role-lead.md'].map(f => OLD_SKILL + f);
// While this file says off, ponytail hides its band. Its `/ponytail band` removes the file to show the band, so a missing one can be a
// choice. install.mjs writes it once.
export const BAND = { plugin: 'ponytail@ponytail', file: '.ponytail-band', text: 'off' };
// The installer that wrote format 1 or 2 would not keep theirs.json up to date, so it must refuse this one.
const FORMAT = 3;
// The files of such a folder work together: they are all updated, or none is. So does a file with the one of its old name.
export const unit = f => /^(statusline|skills\/[^/]+)\//.exec(f)?.[0] ?? renamed.get(f) ?? f;
// differ: from planFiles. A folder that is kept is not named for the one file that changes in it, the language of the status line.
// Nor is a folder that stays named as removed: the files that go from it are, unless another verb names it already.
export function unitsOf(actions, verb, differ) {
  const isNamed = u => actions.some(a => a.verb !== 'remove' && unit(a.f) === u);
  return [...new Set(actions.filter(a => a.verb === verb && !(a.isPart && isNamed(unit(a.f)))).map(a => (a.isPart || differ?.has(unit(a.f)) ? a.f : unit(a.f))))];
}
// Nothing else is ever removed, whatever the manifest says.
const places = /^(?!.*\.\.)((CLAUDE|RTK)\.md$|(commands|hooks|rules|skills|statusline|themes)\/)/;

// A CRLF copy is the same file.
export const hash = data => crypto.createHash('sha256').update(data.toString('latin1').replace(/\r\n/g, '\n'), 'latin1').digest('hex');
const walk = (dir, at = '') => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? walk(`${dir}/${e.name}`, `${at}${e.name}/`) : e.isFile() && e.name !== '.DS_Store' ? [at + e.name] : []);
// isPart, on a file that goes: its folder keeps others. One that cannot be read stays too.
function markParts(claudeDir, actions) {
  const gone = actions.filter(a => a.verb === 'remove'), goes = new Set(gone.map(a => a.f));
  const keeps = dir => { try { return walk(`${claudeDir}/${dir}`, dir).some(f => !goes.has(f)); } catch { return true; } };
  for (const a of gone) if (unit(a.f).endsWith('/')) a.isPart = keeps(unit(a.f));
  return actions;
}
// The tests stay in the repo.
const toInstall = walk(home).filter(f => !f.endsWith('.test.mjs'));

// Every name this setup ever shipped, on any system.
export const names = [...new Set([...toInstall, ...known.keys(), ...renamed.keys(), ...OLD_SKILL_FILES, LANG, BAND.file])];
// Uninstall and restore remove nothing else, whatever the manifest says. The skills of plannotator have the files that its repository
// had, which only the manifest knows.
const namesWith = before => [...names, ...[...before.keys()].filter(isSkill)];
export const shippedFile = f => `${home}/${renamed.get(f) ?? f}`;
const shippedHash = f => (fs.existsSync(shippedFile(f)) ? hash(fs.readFileSync(shippedFile(f))) : undefined);
// No version with a record wrote RTK.md: next to one, this text comes from rtk's own installer.
const knownHashes = (before, f) => (f === 'RTK.md' && before.size ? [] : known.get(f) ?? []);
function isOurs(before, f, data) {
  if (f === LANG) return /^(en|fr)\s*$/.test(String(data));
  if (f === BAND.file) return before.has(f) && String(data).trim() === BAND.text;
  return [before.get(f), shippedHash(f), ...knownHashes(before, f)].includes(hash(data));
}
// The same file as one that this setup put there, whatever its version.
const wasOurs = (before, f, data) => [before.get(f), ...knownHashes(before, f)].includes(hash(data));
const parents = f => f.split('/').slice(0, -1).map((_, i, all) => all.slice(0, i + 1).join('/'));
const isFile = p => { try { return fs.statSync(p).isFile(); } catch { return false; } };

const disk = claudeDir => {
  const real = p => slash(fs.realpathSync.native(p));
  return {
    exists: f => { try { return !!fs.lstatSync(`${claudeDir}/${f}`, { throwIfNoEntry: false }); } catch { return false; } },
    read: f => { const p = `${claudeDir}/${f}`; try { return isFile(p) ? fs.readFileSync(p) : null; } catch { return null; } },
    // Only such a file is ever removed: not through a link, nor outside the Claude dir. The native call also gives the case on disk.
    inside: f => { try { return real(`${claudeDir}/${f}`) === `${real(claudeDir)}/${f}`; } catch { return false; } },
  };
};
// The files of this setup in the Claude dir, also those the person changed: every backup holds them all, so what it lacks was
// not there.
export function ownFiles(claudeDir, before) {
  const { read } = disk(claudeDir);
  return namesWith(before).filter(f => { const data = read(f); return data && (before.has(f) || isOurs(before, f, data)); });
}
// Whether this setup is here. Without its record, these two say nothing: older versions of rtk's own installer
// wrote the same RTK.md.
export const isInstalled = (claudeDir, before) => ownFiles(claudeDir, before).some(f => before.has(f) || !['RTK.md', LANG].includes(f));
// Whether settings.json runs this setup when it runs this script, and not a file of the person with the same name.
export const ourScript = (claudeDir, before) => {
  const own = ownFiles(claudeDir, before);
  return script => (script.startsWith('statusline/') ? own.some(f => f.startsWith('statusline/') && f !== LANG) : own.includes(script) || !disk(claudeDir).exists(script));
};

// Whether a value of the setting "theme" names a theme that this setup put there. With the actions of planBack(): whether it has no file after
// them. One stays when the person changed it, when it is reached through a link, or when theirs comes back under its name.
export const ourTheme = (claudeDir, before, actions) => theme => {
  const f = `themes/${/^custom:(.+)$/.exec(theme)?.[1]}.json`, { exists, read } = disk(claudeDir);
  if (!toInstall.includes(f)) return false;
  return !exists(f) || (actions ? actions.some(a => a.verb === 'remove' && a.f === f) : before.has(f) || (!!read(f) && isOurs(before, f, read(f))));
};

const importsRtk = text => /@\S*\bRTK\.md/.test(text ?? '');

// The folder of the record and the backups in this Claude dir, or of the record in this backup. It has its old name until the next
// run that writes. With both, the one of an older copy of this setup that ran later is not read. A folder with neither is not ours.
export const hasState = dir => ['manifest.json', 'theirs.json', 'backups'].some(f => fs.existsSync(`${dir}/${f}`));
export function stateOf(dir) {
  const now = `${dir}/${ID}`, old = `${dir}/${OLD_ID}`;
  return hasState(old) && !hasState(now) ? old : now;
}

// manifest.json: { format, version: the one of the setup that wrote it,
//   files: { "<path in the Claude dir>": "<hash of what was put there>" },
//   settings: { "<model, env.X, statusLine, hooks.X…>": { wrote: <value of this setup> }, or {} when offered but not written },
//   plugins: { "<plugin>": { added: true }, or {} when it was there or the person removed it },
//   marketplaces: [<those this setup added>],
//   pins: { "<marketplace>": "<the commit this setup put it at>" },
//   band: true once .ponytail-band was there: from then on, a missing one is the choice of the person,
//   speaks: <the language of the installer on a terminal, en or fr, once the person chose it>,
//   plannotator: { added: true when this setup put its program there, noSkills: true until its skills come,
//     path: { file: the startup file that got our line, size: see withLine(), made: true when the file is ours } } }
export function readManifest(file) {
  const entries = v => new Map(Object.entries(v !== null && typeof v === 'object' && !Array.isArray(v) ? v : {}));
  let m = {}, broken;
  if (fs.existsSync(file)) {
    try { m = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
    if (m?.format > FORMAT) throw new Action(`a newer version of this setup is installed here: run git pull, then run ./install.sh again`);
    if (![1, 2, FORMAT].includes(m?.format) || typeof m.files !== 'object' || !m.files) {
      m = {};
      broken = `note: ${file} is damaged and is made again. What you deleted of this setup comes back this time`;
    }
  }
  return { files: entries(m.files), settings: entries(m.settings), plugins: entries(m.plugins), marketplaces: Array.isArray(m.marketplaces) ? m.marketplaces : [], pins: entries(m.pins), band: m.band || Object.hasOwn(m.files ?? {}, BAND.file) || undefined, speaks: m.speaks, plannotator: { ...m.plannotator }, version: m.version, broken };
}
export function manifestText({ version, files, settings, plugins, marketplaces, pins, band, speaks, plannotator = {} }) {
  const sorted = map => Object.fromEntries([...map].sort(([a], [b]) => (a < b ? -1 : 1)));
  return JSON.stringify({ format: FORMAT, version, files: sorted(files), settings: sorted(settings), plugins: sorted(plugins), marketplaces, pins: sorted(pins), band, speaks, plannotator: Object.keys(plannotator).length ? plannotator : undefined }, null, 2) + '\n';
}

// herdr-showcase drives herdr and the macOS window capture. merge.mjs says why Windows has no close-stdin.
const forHere = f => (f.startsWith('skills/herdr-showcase/') ? hasHerdr && process.platform === 'darwin' : f === 'hooks/herdr-design-gate.mjs' ? hasHerdr : f === 'hooks/close-stdin.mjs' ? !win : true);
// The names --take knows here for the files: a file, or a folder whose files work together, with its last slash.
export const fileNames = () => [...new Set(toInstall.filter(forHere).map(unit))];
export const fileName = name => fileNames().find(u => u === unit(name) || u === `${name}/`);
// How many of a kind a first install brings: it has no old name.
export const countOf = kind => fileNames().filter(u => u.startsWith(`${kind}/`) && u !== OLD_SKILL).length;

// The folders that these actions make.
const madeFor = (actions, exists) => [...new Set(actions.filter(a => a.next).flatMap(a => parents(a.f)).filter(d => !exists(d)))];

// What is at f, beside its next text, null when this setup has none any more. needed(f): it comes back when it was deleted.
function lookAt(f, next, { before, exists, read, needed = () => false }) {
  const data = read(f);
  let state;
  // One that exists but cannot be read is refused later, before the first write.
  if (!data) state = exists(f) ? 'update' : [f, oldName(f)].some(n => before.has(n) && !exists(n)) && !needed(f) ? 'deleted' : 'add';
  else if (next?.equals(data)) state = 'same';
  else if (wasOurs(before, f, data) || (next && hash(next) === hash(data))) state = next ? 'update' : 'remove';
  else state = before.has(f) ? 'changed' : 'theirs';
  return { f, data, next, state };
}
// items: from lookAt(), with the mode of the next file, and its name in `to` when it is another one. hint: --replace would do more.
function planUnits(items, { before, inside, replace, take = [] }) {
  const units = new Map(), actions = [], lines = [], files = new Map(), differ = new Map();
  let hint = false;
  for (const item of items) units.set(unit(item.f), [...(units.get(unit(item.f)) ?? []), item]);
  for (const [name, all] of units) {
    const current = all.filter(i => i.next);
    const stays = (current.length ? current : all).filter(i => ['changed', 'theirs', 'deleted'].includes(i.state));
    const frozen = stays.length > 0 && !((replace || take.includes(name)) && current.length);
    for (const { f, data, next, mode, state, to } of all) {
      if (frozen) {
        const was = ['changed', 'deleted'].includes(state) ? before.get(f) ?? before.get(oldName(f)) : data && state !== 'theirs' && hash(data);
        if (was) files.set(f, was);
      } else if (next) {
        files.set(to ?? f, hash(next));
        const verb = { deleted: 'add', changed: 'replace', theirs: 'replace' }[state] ?? state;
        if (verb !== 'same') actions.push({ verb: to ? 'add' : verb, f: to ?? f, next, mode, theirs: state === 'theirs' });
        if (to && inside(f)) actions.push({ verb: 'remove', f, theirs: state === 'theirs' });
      } else if (state === 'remove' && !inside(f)) {
        files.set(f, hash(data));
        lines.push(`kept: ${f}, reached through a link: remove it yourself if you do not need it`);
      } else if (state === 'remove') {
        actions.push({ verb: 'remove', f });
        if (f === 'CLAUDE.md') lines.push(`note: the instructions of this setup are now in ${RULES}, CLAUDE.md is yours to write`);
      }
      if (state === 'changed' && (frozen || !next)) lines.push(`kept: ${f}, which you changed`);
      if (state === 'theirs' && next && frozen) lines.push(`kept: ${f}, yours or changed by you`);
    }
    if (!frozen) continue;
    const theirs = stays.filter(i => i.next && i.state !== 'deleted').map(i => i.f);
    if (theirs.length) differ.set(name, theirs);
    const gone = stays.filter(i => i.state === 'deleted').map(i => i.f);
    if (gone.length) lines.push(`note: ${gone.length === all.length ? name : gone.join(', ')} stays deleted`);
    if (current.length > stays.length) lines.push(`note: the other files of ${name} are not updated either, they work together`);
    hint ||= current.length > 0;
  }
  return { actions, lines, files, differ, hint };
}

// before: the files of the manifest. made: the folders of theirs.json. take: names, those of fileNames among them. Gives what to
// do, what to tell the person, the files and folders of the next record, and in `differ` the files of the person that stay where
// this setup has its own: { name: [files] }. noted: the names there that a line gives the command for.
export function planFiles({ claudeDir, lang, replace, take = [], before, made }) {
  const { exists, read, inside } = disk(claudeDir);

  const claudeMd = read('CLAUDE.md');
  const oldRules = claudeMd && inside('CLAUDE.md') && wasOurs(before, 'CLAUDE.md', claudeMd);
  const theirRules = claudeMd && !oldRules ? String(claudeMd) : '';
  // A deleted file comes back when settings.json runs it, or when it replaces the CLAUDE.md that goes.
  const needed = f => /^(statusline|hooks)\//.test(f) || (oldRules && f.startsWith('rules/'));
  // rtk's own installer writes it too: it only goes with the CLAUDE.md of an older install, not when theirs imports it.
  const keepsRtk = importsRtk(theirRules) || !isInstalled(claudeDir, before);

  // A file of the skill that the person changed under its old name, or has under the new one, leaves both names as they are: a second
  // copy, or a SKILL.md that leads nowhere, would be worse. So does the skill they deleted. Not another file that is missing: a run
  // killed while it moves the skill leaves the same. --take of either name, and --replace, move over.
  const moving = [SKILL, OLD_SKILL].some(u => take.includes(u));
  if (moving) take = [...take, SKILL, OLD_SKILL];
  const oldFiles = names.filter(f => f.startsWith(OLD_SKILL)), bothFiles = [...names.filter(f => f.startsWith(SKILL)), ...oldFiles];
  const changed = f => { const data = read(f); return !!data && !isOurs(before, f, data); };
  const cameFromUs = f => before.has(f) || (!!read(f) && wasOurs(before, f, read(f)));
  // The template tells the skill without a record too: of its versions since that record came, no hash is known.
  const hadOld = oldFiles.some(cameFromUs) || exists(`${OLD_SKILL}templates/orchestrator.md`);
  const held = hadOld && !replace && !moving && !before.has(`${SKILL}SKILL.md`)
    && (!exists(`${OLD_SKILL}SKILL.md`) || bothFiles.some(changed));
  const isHeld = f => held && (f.startsWith(SKILL) || f.startsWith(OLD_SKILL));

  const shipped = toInstall.filter(f => forHere(f) && !isHeld(f) && (hadOld || f !== `${OLD_SKILL}SKILL.md`));
  const retired = [...new Set([...before.keys(), ...known.keys(), ...renamed.keys()])].filter(f =>
    places.test(f) && !isHeld(f) && !shipped.includes(f) && f !== LANG && !isSkill(f) && !(f === 'RTK.md' && keepsRtk) && (inside(f) || before.has(f) || f.startsWith('rules/')) && read(f));

  // Changed under its old name, a file stands for the new one: Claude Code would load both.
  const stands = new Map(shipped.filter(f => !exists(f)).map(f => [f, oldName(f)]).filter(([, old]) => old && read(old) && !wasOurs(before, old, read(old))));
  const look = (f, isShipped) => {
    const next = isShipped ? fs.readFileSync(`${home}/${f}`) : null, mode = isShipped && fs.statSync(shippedFile(f)).mode & 0o777;
    if (isShipped && stands.has(f)) return { ...look(stands.get(f)), next, mode, to: f };
    return { ...lookAt(f, next, { before, exists, read, needed }), mode };
  };
  const { actions, lines, files, differ, hint } = planUnits([...shipped.map(f => look(f, true)), ...retired.filter(f => ![...stands.values()].includes(f)).map(f => look(f, false))], { before, inside, replace, take });
  if (hint) lines.push("note: to take this setup's version of these files, and all its settings, run ./install.sh --replace: yours are saved first");

  const noted = [];
  if (held) {
    for (const f of oldFiles) if (before.has(f)) files.set(f, before.get(f));
    const theirs = bothFiles.filter(changed);
    for (const f of theirs) lines.push(`kept: ${f}, ${before.has(f) ? 'which you changed' : 'yours or changed by you'}`);
    if (theirs.length) { differ.set(unit(theirs[0]), theirs); noted.push(unit(theirs[0])); }
    lines.push(`note: ${OLD_SKILL} is now ${SKILL}, which is not installed: what you have, changed or deleted under either name stays. To take it, with yours saved first: ./install.sh --take ${SKILL.slice(0, -1)}`);
  }

  // planSkills() has their next text.
  for (const [f, was] of before) if (isSkill(f)) files.set(f, was);
  const removes = f => actions.some(a => a.verb === 'remove' && a.f === f);
  for (const [old, f] of renamed) {
    if (read(old) && !removes(old) && (exists(f) || actions.some(a => a.f === f))) lines.push(`note: Claude loads both ${f} and ${old}: delete the one you do not need`);
  }
  if (removes('CLAUDE.md') && exists('RTK.md') && !removes('RTK.md')) {
    lines.push('note: your RTK.md is kept but was loaded by the CLAUDE.md that goes: to keep using it, write @RTK.md in a new CLAUDE.md');
  }

  // The language is chosen at each install: never kept against it.
  const had = read(LANG), next = Buffer.from(`${lang}\n`), sameLang = had && String(had).trim() === lang;
  if (!sameLang) actions.push({ verb: exists(LANG) ? 'update' : 'add', f: LANG, next });
  files.set(LANG, hash(sameLang ? had : next));
  // Once removed, it is the person's.
  if (before.has(BAND.file) && exists(BAND.file)) files.set(BAND.file, before.get(BAND.file));

  // ponytail: finds whole lines of today's text only, so rules that were reworded or are from an older version are missed.
  const long = new Set(String(fs.readFileSync(`${home}/${RULES}`)).split(/\r?\n/).filter(l => l.length > 60));
  const twice = theirRules.split(/\r?\n/).filter(l => long.has(l)).length;
  if (twice >= 3 && files.has(RULES) && (exists(RULES) || actions.some(a => a.f === RULES))) {
    lines.push(`note: your CLAUDE.md holds ${twice} paragraphs that are also in ${RULES}: Claude may load them twice. Remove them from CLAUDE.md`);
  }
  // An install from before theirs.json: the folders that hold its files are taken for its own, and only go when empty.
  const folders = [...new Set([...(made ?? ownFiles(claudeDir, before).flatMap(parents)),
    ...madeFor(actions, exists)])].sort();
  return { actions: markParts(claudeDir, actions), lines, files, folders, differ, noted };
}

// The skills that come with the program of plannotator, once their source is there. source: the files of skillFiles(). all: also those that were
// never put here. One that is there without a record is the person's, even with the same text.
export function planSkills({ claudeDir, before, source, all }) {
  const { exists, read, inside } = disk(claudeDir), mine = [...before.keys()].filter(isSkill), at = { before, exists, read };
  const items = [...source].filter(([f]) => all || mine.some(m => unit(m) === unit(f))).map(([f, { data, mode }]) => {
    const item = { ...lookAt(f, data, at), mode };
    return item.data && !before.has(f) ? { ...item, state: 'theirs' } : item;
  });
  const { actions, lines, files, differ } = planUnits([...items, ...mine.filter(f => !source.has(f) && read(f)).map(f => lookAt(f, null, at))], { before, inside });
  return { actions: markParts(claudeDir, actions), lines, files, folders: madeFor(actions, exists), differ };
}

// How many commands, skills… the person has beside those of this setup. own: from ownFiles. differ: from planFiles.
export function countTheirs(claudeDir, own, differ) {
  const list = (dir, deep) => {
    let all = [];
    try { all = fs.readdirSync(`${claudeDir}/${dir}`, { withFileTypes: true }).filter(e => !e.name.startsWith('.')); } catch {}
    // A link counts for one: it could lead back here.
    return all.flatMap(e => (deep && e.isDirectory() ? list(`${dir}/${e.name}`, deep) : (deep ? dir === 'hooks' || (dir === 'themes' ? /\.json$/ : /\.md$/).test(e.name) || e.isSymbolicLink() : !e.isFile()) ? [`${dir}/${e.name}`] : []));
  };
  const known = [...own, ...differ.keys(), ...[...differ.values()].flat()], isKnown = f => known.some(k => k === f || k.startsWith(`${f}/`) || (k.endsWith('/') && f.startsWith(k)));
  const all = { 'CLAUDE.md': isFile(`${claudeDir}/CLAUDE.md`) ? ['CLAUDE.md'] : [] };
  for (const dir of ['commands', 'skills', 'agents', 'hooks', 'rules', 'output-styles', 'themes']) all[dir] = list(dir, dir !== 'skills');
  return Object.fromEntries(Object.entries(all).map(([what, files]) => [what, files.filter(f => !isKnown(f)).length]).filter(([, n]) => n));
}

// Uninstall, or restore with `to`: { dir: the backup, files: those of its manifest, find(f): the copy to put back,
// leaves(f): it says nothing of this file }. originals: the folders that hold what this setup replaced, best first. kept: the
// files that stay, because the person changed them.
export function planBack({ claudeDir, before, originals, to }) {
  const { exists, read, inside } = disk(claudeDir);
  const actions = [], lines = [], kept = [], keep = (f, why) => { kept.push(f); lines.push(`kept: ${f}, ${why}`); };
  // Never an old text of this setup. RTK.md in a backup is one, unless the CLAUDE.md that comes back imports it.
  const theirs = f => originals.map(dir => `${dir}/${f}`).find(p => isFile(p) && ((f === 'RTK.md' && importsRtk(newClaudeMd()?.next)) || ![before, new Map()].some(files => isOurs(files, f, fs.readFileSync(p)))));
  // What this run does with CLAUDE.md, which comes before RTK.md in `names`.
  const newClaudeMd = () => actions.find(a => a.f === 'CLAUDE.md');
  const keepsRtk = () => !isInstalled(claudeDir, before) || importsRtk((newClaudeMd() ?? { next: read('CLAUDE.md') }).next);
  const put = (f, from) => actions.push({ verb: 'restore', f, next: fs.readFileSync(from), mode: fs.statSync(from).mode & 0o777, exact: true });
  for (const f of new Set([...namesWith(before), ...(to ? walk(to.dir) : []).filter(f => places.test(f))])) {
    const data = read(f), copy = to?.find(f);
    if (copy) {
      if (data?.equals(fs.readFileSync(copy))) continue;
      if (data && !isOurs(before, f, data)) lines.push(`replaced: ${f}, which you changed since. Your version is in the backup made now`);
      put(f, copy);
      continue;
    }
    if (to?.leaves(f) || (f === BAND.file && !before.has(f))) continue;
    const own = to?.files.has(f) ? undefined : theirs(f);
    if (!data) {
      // An update took ours away without giving theirs back.
      if (!to && own && !toInstall.includes(f) && before.size && !exists(f)) put(f, own);
    } else if (!isOurs(before, f, data) || (f === 'RTK.md' && keepsRtk())) {
      if ((before.has(f) || !to) && !(own && data.equals(fs.readFileSync(own)))) keep(f, before.has(f) ? 'which you changed' : 'yours or changed by you');
    } else if (own) put(f, own);
    else if (inside(f)) actions.push({ verb: 'remove', f });
    else lines.push(`kept: ${f}, reached through a link: remove it yourself if you do not need it`);
  }
  for (const f of before.keys()) {
    if (!names.includes(f) && !isSkill(f) && places.test(f) && inside(f) && !to?.files.has(f)) lines.push(`kept: ${f}, which this version of the setup does not know`);
  }
  return { actions: markParts(claudeDir, actions), lines, kept };
}

// Removes these folders when they are empty, and nothing else: only those that a file of this setup can be in. Gives the lines
// that say which one it could not remove.
export function removeFolders(claudeDir, folders) {
  const { inside } = disk(claudeDir), possible = new Set(names.flatMap(parents)), lines = [];
  for (const d of [...(folders ?? possible)].filter(d => (possible.has(d) || isSkill(d)) && inside(d)).sort((a, b) => b.length - a.length)) {
    try { fs.rmdirSync(`${claudeDir}/${d}`); } catch (e) { if (!['ENOTEMPTY', 'EEXIST'].includes(e.code)) lines.push(`kept: ${d}/, which could not be removed (${e.code})`); }
  }
  return lines;
}

// What the status line wrote: each snapshot of it has this field. A killed one can leave a temp file or its lock.
export function snapshots(claudeDir) {
  const { read, inside } = disk(claudeDir), sessions = 'statusline-sessions';
  let all = [];
  try { all = fs.readdirSync(`${claudeDir}/${sessions}`).filter(f => /^([\w-]+\.json(\.(\d+\.)?tmp)?|refresh\.lock)$/.test(f)).map(f => `${sessions}/${f}`); } catch {}
  const written = f => { const data = read(f); try { return data && (/\.(tmp|lock)$/.test(f) || JSON.parse(String(data)).captured_at !== undefined); } catch { return false; } };
  return ['statusline-input.json', ...all].filter(f => inside(f) && written(f));
}

// The programs that start Claude Code with a second account. They hold no path: any home works, whatever the code page of a
// Windows console. Without the checksum of its mark, one that the person changed would look like one of an older version.
const checksum = text => hash(Buffer.from(text)).slice(0, 16);
function commandTexts(name) {
  const mark = `${ID}, account ${name}, CHECKSUM`, what = `Starts Claude Code with the account in ~/.claude-${name}. Made and removed by install.sh, with --account ${name}.`;
  const missing = `claude-${name}: Claude Code was not found. Install it (https://code.claude.com), then run claude-${name} again`;
  // Claude Code itself is searched as install.sh does.
  const texts = { [`claude-${name}`]: `#!/bin/sh
# ${mark}
# ${what}
export CLAUDE_CONFIG_DIR="${win ? '$USERPROFILE\\' : '$HOME/'}.claude-${name}"
claude="$HOME/.local/bin/claude"
if ! { [ -f "$claude" ] && [ -x "$claude" ]; }; then
  claude=$(command -v claude) || { echo "${missing}" >&2; exit 127; }
fi
exec "$claude" "$@"
` };
  // The folder of PATH is searched, never the current one. npm installs a script: in its own cmd, it does not end this one, and
  // the @ keeps cmd from taking quotes away. The first of the two on PATH wins, but for the claude.exe in WindowsApps, which can
  // be the alias of Claude Desktop: it comes last.
  // ponytail: a PATH of nearly 8191 characters, the longest line of cmd, does not fit in this loop.
  if (win) texts[`claude-${name}.cmd`] = `@echo off
rem ${mark}
rem ${what}
setlocal EnableExtensions DisableDelayedExpansion
set "CLAUDE_CONFIG_DIR=%USERPROFILE%\\.claude-${name}"
set "claude=%USERPROFILE%\\.local\\bin\\claude.exe"
if exist "%claude%" goto program
set "dirs=%PATH:"=%"
set "dirs=%dirs:\\;=;%"
for %%D in ("%dirs:;=" "%") do if not "%%~D"=="" if /i not "%%~nxD"=="WindowsApps" (
  if exist "%%~D\\claude.exe" set "claude=%%~D\\claude.exe"& goto program
  if exist "%%~D\\claude.cmd" set "claude=%%~D\\claude.cmd"& goto script
)
for %%P in (claude.exe) do set "claude=%%~$PATH:P"
if defined claude goto program
>&2 echo ${missing}
exit /b 127
:program
"%claude%" %*
exit /b %ERRORLEVEL%
:script
"%ComSpec%" /d /c @"%claude%" %*
exit /b %ERRORLEVEL%
`.replace(/\n/g, '\r\n');
  return Object.entries(texts).map(([f, text]) => [f, text.replace('CHECKSUM', checksum(text.replace('CHECKSUM', '')))]);
}
// taken: a program that has the name of the command and is not of this setup. files: { file, next, state, verb when it must be
// written }. state is none, ours, changed by the person, or theirs.
export function accountCommands(name) {
  const bin = `${userHome}/.local/bin`, mark = new RegExp(`(?:${ID}|${OLD_ID}), account ${literal(name)}, ([0-9a-f]{16})`);
  const look = file => {
    let plain, text = '';
    try { plain = fs.lstatSync(file).isFile(); } catch { return { state: 'none' }; }
    try { text = fs.readFileSync(file, 'utf8'); } catch {}
    const sum = mark.exec(text)?.[1];
    if (!sum) return { state: 'theirs' };
    return { text, state: plain && checksum(text.replace(sum, '')) === sum ? 'ours' : 'changed' };
  };
  const names = (win ? ['', '.com', '.exe', '.bat', '.cmd', '.ps1'] : ['']).map(end => `claude-${name}${end}`), all = dir => names.map(f => `${slash(dir)}/${f}`);
  const onPath = (process.env.PATH ?? '').split(path.delimiter).filter(path.isAbsolute).flatMap(all).filter(isFile);
  return {
    taken: [...all(bin), ...onPath].find(f => look(f).state === 'theirs'),
    files: commandTexts(name).map(([f, next]) => {
      const file = `${bin}/${f}`, { state, text } = look(file);
      return { file, next, state, verb: { none: 'add', ours: text !== next && 'update' }[state] || undefined };
    }),
  };
}
