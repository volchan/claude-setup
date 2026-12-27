// Which files this setup adds, updates, keeps or removes in the Claude dir, and the record of what it put there.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Action, has, hasHerdr, slash } from './merge.mjs';

const setup = path.dirname(fileURLToPath(import.meta.url));
const home = slash(path.join(setup, '../home'));
// Hashes of every version shipped before the manifest existed, to recognise those installs. The list is complete: what came
// later is in the manifest.
const known = new Map(Object.entries(JSON.parse(fs.readFileSync(path.join(setup, 'known-files.json'), 'utf8'))));
const LANG = 'statusline/lang', RULES = 'rules/claude-setup.md', RTK_RULES = 'rules/claude-setup-rtk.md';
// Format 1 holds the files only: the installer that wrote it would drop the rest, so it must refuse this one.
const FORMAT = 2;
// The files of such a folder work together: they are all updated, or none is.
const unit = f => /^(statusline|skills\/[^/]+)\//.exec(f)?.[0] ?? f;
// Nothing else is ever removed, whatever the manifest says.
const places = /^((CLAUDE|RTK)\.md$|(commands|hooks|rules|skills|statusline)\/)/;

// A CRLF copy is the same file.
const hash = data => crypto.createHash('sha256').update(data.toString('latin1').replace(/\r\n/g, '\n'), 'latin1').digest('hex');
const walk = (dir, at = '') => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? walk(`${dir}/${e.name}`, `${at}${e.name}/`) : e.isFile() && e.name !== '.DS_Store' ? [at + e.name] : []);

// manifest.json: { format,
//   files: { "<path in the Claude dir>": "<hash of what was put there>" },
//   settings: { "<model, env.X, statusLine, hooks.X…>": { wrote: <value of this setup> }, or {} when offered but not written },
//   plugins: { "<plugin>": { added: true }, or {} when it was there or the person removed it },
//   marketplaces: [<those this setup added>] }
export function readManifest(file) {
  const entries = v => new Map(Object.entries(v !== null && typeof v === 'object' && !Array.isArray(v) ? v : {}));
  let m = {}, broken;
  if (fs.existsSync(file)) {
    try { m = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
    if (m?.format > FORMAT) throw new Action(`a newer version of this setup is installed here: run git pull, then run ./install.sh again`);
    if (![1, FORMAT].includes(m?.format) || typeof m.files !== 'object' || !m.files) {
      m = {};
      broken = `note: ${file} is damaged and is made again. What you deleted of this setup comes back this time`;
    }
  }
  return { files: entries(m.files), settings: entries(m.settings), plugins: entries(m.plugins), marketplaces: Array.isArray(m.marketplaces) ? m.marketplaces : [], broken };
}
export function manifestText({ files, settings, plugins, marketplaces }) {
  const sorted = map => Object.fromEntries([...map].sort(([a], [b]) => (a < b ? -1 : 1)));
  return JSON.stringify({ format: FORMAT, files: sorted(files), settings: sorted(settings), plugins: sorted(plugins), marketplaces }, null, 2) + '\n';
}

// before: the files of the manifest. Gives what to do, what to tell the person, and the files of the next manifest.
export function planFiles({ claudeDir, lang, replace, before }) {
  const exists = f => { try { return !!fs.lstatSync(`${claudeDir}/${f}`, { throwIfNoEntry: false }); } catch { return false; } };
  const read = f => { const p = `${claudeDir}/${f}`; try { return fs.statSync(p).isFile() ? fs.readFileSync(p) : null; } catch { return null; } };
  // Only such a file is ever removed: not through a link, nor outside the Claude dir. The native call also gives the case on disk.
  const real = p => slash(fs.realpathSync.native(p));
  const inside = f => { try { return real(`${claudeDir}/${f}`) === `${real(claudeDir)}/${f}`; } catch { return false; } };
  const ours = (f, data) => [before.get(f), ...(known.get(f) ?? [])].includes(hash(data));

  const claudeMd = read('CLAUDE.md');
  const oldRules = claudeMd && inside('CLAUDE.md') && ours('CLAUDE.md', claudeMd);
  const theirRules = claudeMd && !oldRules ? String(claudeMd) : '';
  // A deleted file comes back when settings.json runs it, or when it replaces the CLAUDE.md that goes.
  const needed = f => /^(statusline|hooks)\//.test(f) || (oldRules && f.startsWith('rules/'));
  // rtk's own installer sets this up too: their import works as it is, and ours next to it would load the text twice.
  const importsRtk = /@\S*\bRTK\.md/.test(theirRules) && exists('RTK.md');

  const shipped = walk(home).filter(f => {
    // herdr-showcase drives the macOS window capture: other systems do not get it.
    if (f.startsWith('skills/herdr-showcase/')) return process.platform === 'darwin';
    if (f === 'hooks/herdr-design-gate.sh') return hasHerdr;
    return f !== RTK_RULES || (has('rtk') && !importsRtk);
  });
  const retired = [...new Set([...before.keys(), ...known.keys()])].filter(f =>
    places.test(f) && !shipped.includes(f) && f !== LANG && !(f === 'RTK.md' && importsRtk) && inside(f) && read(f));

  const look = (f, isShipped) => {
    const data = read(f), next = isShipped ? fs.readFileSync(`${home}/${f}`) : null;
    let state;
    // One that exists but cannot be read is refused later, before the first write.
    if (!data) state = exists(f) ? 'update' : before.has(f) && !needed(f) ? 'deleted' : 'add';
    else if (next?.equals(data)) state = 'same';
    else if (ours(f, data) || (next && hash(next) === hash(data))) state = next ? 'update' : 'remove';
    else state = before.has(f) ? 'changed' : 'theirs';
    return { f, data, next, state };
  };
  const units = new Map();
  for (const item of [...shipped.map(f => look(f, true)), ...retired.map(f => look(f, false))]) {
    units.set(unit(item.f), [...(units.get(unit(item.f)) ?? []), item]);
  }

  const actions = [], lines = [], files = new Map();
  let hint = false;
  for (const [name, all] of units) {
    const current = all.filter(i => i.next);
    const stays = (current.length ? current : all).filter(i => ['changed', 'theirs', 'deleted'].includes(i.state));
    const frozen = stays.length > 0 && !(replace && current.length);
    for (const { f, data, next, state } of all) {
      if (frozen) {
        const was = ['changed', 'deleted'].includes(state) ? before.get(f) : data && state !== 'theirs' && hash(data);
        if (was) files.set(f, was);
      } else if (next) {
        files.set(f, hash(next));
        const verb = { deleted: 'add', changed: 'replace', theirs: 'replace' }[state] ?? state;
        if (verb !== 'same') actions.push({ verb, f, next, mode: fs.statSync(`${home}/${f}`).mode & 0o777, theirs: state === 'theirs' });
      } else if (state === 'remove') {
        actions.push({ verb: 'remove', f });
        if (f === 'CLAUDE.md') lines.push(`note: the instructions of this setup are now in ${RULES}, CLAUDE.md is yours to write`);
      }
      if (state === 'changed' && (frozen || !next)) lines.push(`kept: ${f}, which you changed`);
      if (state === 'theirs' && next && frozen) lines.push(`kept: ${f}, yours or changed by you`);
    }
    if (!frozen) continue;
    const gone = stays.filter(i => i.state === 'deleted').map(i => i.f);
    if (gone.length) lines.push(`note: ${gone.length === all.length ? name : gone.join(', ')} stays deleted`);
    if (current.length > stays.length) lines.push(`note: the other files of ${name} are not updated either, they work together`);
    hint ||= current.length > 0;
  }
  if (hint) lines.push("note: to take this setup's version of these files, and all its settings, run ./install.sh --replace: yours are saved first");

  const removes = f => actions.some(a => a.verb === 'remove' && a.f === f);
  if (removes('CLAUDE.md') && exists('RTK.md') && !removes('RTK.md')) {
    lines.push('note: your RTK.md is kept but was loaded by the CLAUDE.md that goes: to keep using it, write @RTK.md in a new CLAUDE.md');
  }

  // The language is chosen at each install: never kept against it.
  const had = read(LANG), next = Buffer.from(`${lang}\n`), sameLang = had && String(had).trim() === lang;
  if (!sameLang) actions.push({ verb: exists(LANG) ? 'update' : 'add', f: LANG, next });
  files.set(LANG, hash(sameLang ? had : next));

  // ponytail: finds whole lines of today's text only, so rules that were reworded or are from an older version are missed.
  const long = new Set(String(fs.readFileSync(`${home}/${RULES}`)).split(/\r?\n/).filter(l => l.length > 60));
  const twice = theirRules.split(/\r?\n/).filter(l => long.has(l)).length;
  if (twice >= 3 && files.has(RULES) && (exists(RULES) || actions.some(a => a.f === RULES))) {
    lines.push(`note: your CLAUDE.md holds ${twice} paragraphs that are also in ${RULES}: Claude may load them twice. Remove them from CLAUDE.md`);
  }
  return { actions, lines, files };
}
