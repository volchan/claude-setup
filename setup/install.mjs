// Installs this setup in the person's Claude dir. install.sh finds the programs, then starts it:
// node install.mjs <claude dir> <claude program or ""> <" inside WSL" or ""> <1 on a terminal, or ""> [options]
// Exit codes: 0 done, 1 error, 2 the person must act (last line starts with "ACTION:").
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify, stripVTControlCharacters } from 'node:util';
import { createInterface } from 'node:readline';
import { manifestText, planFiles, readManifest } from './files.mjs';
import { Action, claudePlugins, covers, doctor, has, herdr, plan, planPlugins, settingKeys, slash } from './merge.mjs';

const [claudeDir, claude, inside, terminal, ...options] = process.argv.slice(2);
const again = 'then run ./install.sh again';
const { R_OK, W_OK } = fs.constants;
const MINUTE = 60_000;
const usage = `Usage: ./install.sh [options]
Installs this setup, or updates it. What is yours is kept.
  --dry-run        show what would change, write nothing
  --take <names>   take this setup's value for these settings, deleted ones included, after a backup:
                   model,theme or env.PLANNOTATOR_PORT or modelSettings or all
  --replace        --take all, and the same for the files you also have, changed or deleted; your CLAUDE.md is kept
  --lang en|fr     language of the status line
  --skip-plugins   leave the marketplaces and plugins alone
  --doctor         show the state of this machine as JSON
  --help           show this`;

const can = (p, rights) => { try { fs.accessSync(p, rights); return true; } catch { return false; } };
const isLink = p => { try { return fs.lstatSync(p).isSymbolicLink(); } catch { return false; } };
// Lets a Ctrl-C be handled between two files: the rest of the copy is synchronous.
const breathe = () => new Promise(r => setImmediate(r));

// Where a file really is: a link stays a link, its target is what gets written.
function target(p) {
  if (!isLink(p)) return p;
  try { return slash(fs.realpathSync(p)); } catch { throw new Action(`${p} is a link to a missing file: repair or remove it, ${again}`); }
}

function mustBeWritable(file) {
  let p = target(file);
  if (fs.existsSync(p) && !(fs.statSync(p).isFile() && can(p, R_OK | W_OK))) {
    throw new Action(`${p} must be a file you can read and write: fix it or move it away, ${again}`);
  }
  // A missing Windows drive is its own parent.
  do p = path.dirname(p); while (!fs.existsSync(p) && !isLink(p) && p !== path.dirname(p));
  if (!(fs.existsSync(p) && fs.statSync(p).isDirectory() && can(p, W_OK))) {
    throw new Action(`${p} must be a folder you can write in: fix it or move it away, ${again}`);
  }
}

// Like cp -p.
function copy(from, to) {
  const s = fs.statSync(from);
  fs.copyFileSync(from, to);
  try { fs.chownSync(to, s.uid, s.gid); } catch {}
  fs.chmodSync(to, s.mode);
  fs.utimesSync(to, s.atime, s.mtime);
}

function ask(question) {
  // Without readline's own terminal mode, Ctrl-C stays a signal.
  const input = createInterface({ input: process.stdin, terminal: false });
  process.stderr.write(question);
  return new Promise(resolve => {
    input.once('line', answer => { resolve(answer.trim()); input.close(); });
    input.once('close', () => resolve(''));
  });
}

// New files are made next to the old ones, then renamed: a full disk or Ctrl-C before that leaves the person's files as
// they were.
const staged = [];
let stopped = '', unfinishedBackup = '';
function stage(dest, data, mode) {
  const tmp = `${dest}.claude-setup-tmp`;
  staged.push({ tmp, dest, isNew: !fs.existsSync(dest) });
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.rmSync(tmp, { force: true });
  // The first copy gives the new file the rights of the one it replaces.
  if (fs.existsSync(dest)) copy(dest, tmp);
  fs.writeFileSync(tmp, data, { mode });
}
function cleanUp() {
  for (const { tmp } of staged) fs.rmSync(tmp, { force: true });
  if (unfinishedBackup) fs.rmSync(unfinishedBackup, { recursive: true, force: true });
  if (stopped) console.error(`error: the install stopped before the end, ${stopped}`);
}
for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) {
  process.on(signal, () => { cleanUp(); process.exit(code); });
}

function run(program, args) {
  const child = promisify(execFile)(program, args, { maxBuffer: 1e8 });
  child.child.stdin.end();
  return child;
}

// Runs `claude plugin …` and gives why it failed, or nothing. Through bash: on Windows `claude` can be a shell script.
async function claudePlugin(...args) {
  try {
    await run('bash', ['-c', 'exec "$0" "$@"', claude, 'plugin', ...args]);
  } catch (e) {
    const lines = stripVTControlCharacters(`${e.stderr ?? ''}\n${e.stdout ?? ''}`).split(/[\r\n]+/).filter(l => l.trim());
    const line = lines.find(l => /✘|fail|error|fatal|denied|not found/i.test(l)) ?? lines[0] ?? `no reason given (exit code ${e.code})`;
    // git's configuration and the proxy address may hold a password or a token.
    return line.replace(/^.*✘/, '').replace(/\/\/[^/\s]*@/g, '//').replace(/[^\s/'"]+:[^\s/'"]+@/g, '')
      .replace(/authorization: *(\w+ +)?\S+|\b(gh[a-z]_|github_pat_|glpat-|sk-)[\w-]+|(?<=[?&][^=\s]*=)[^&\s'"]+/gi, '***')
      .replace(/[\x00-\x1f\x7f-\x9f]/g, '').trim().slice(0, 500);
  }
}

// Gives the lines that say what failed. What fails is tried again once at the end, but not when that would only make the
// person wait: without network a single marketplace can take four minutes to give up.
// done: called after each success.
async function installPlugins(sources, plugins, done) {
  const failed = new Map();
  let worked = false;
  const attempt = async (name, source) => {
    const start = Date.now();
    let reason = await claudePlugin(...(source ? ['marketplace', 'add', source] : ['install', name, '--scope', 'user']));
    if (reason && source) {
      // Older Claude Code versions refuse to add a marketplace they already have.
      const update = await claudePlugin('marketplace', 'update', name);
      reason = update && (/already/i.test(reason) ? update : reason);
    }
    if (reason) { failed.set(name, { reason, slow: Date.now() - start > MINUTE }); return; }
    failed.delete(name);
    worked = true;
    done(name);
    if (!source) console.log(`plugin ${name}`);
  };
  const line = ([name, { reason }]) => `  ${name}: ${reason}`;

  for (const [name, source] of [...Object.entries(sources), ...plugins.map(p => [p])]) {
    await attempt(name, source);
    const slow = [...failed.values()].filter(f => f.slow).length;
    if (worked ? slow === 2 : slow || failed.size === 3) {
      return ['not installed: the network looks down, so the marketplaces and plugins after these were not tried.', ...[...failed].map(line)];
    }
  }

  const noMarketplace = name => failed.has(name.split('@')[1]);
  const deadline = Date.now() + MINUTE;
  for (const [name, { slow }] of [...failed]) {
    if (!slow && !noMarketplace(name) && Date.now() < deadline) await attempt(name, sources[name]);
  }
  if (!failed.size) return [];
  const lines = ['not installed:'];
  for (const entry of failed) {
    if (noMarketplace(entry[0])) continue;
    lines.push(line(entry));
    const without = [...failed.keys()].filter(name => name.endsWith(`@${entry[0]}`));
    if (without.length) lines.push(`    and its plugins: ${without.join(', ')}`);
  }
  return lines;
}

// Keeps the 5 newest dated backups, the one of this run included. Those without a manifest are older than it and may hold
// the only copy of a file of the person: they stay, like `original` and anything else.
function pruneBackups(dir, current) {
  if (!fs.existsSync(`${dir}/${current}`)) return;
  const dated = fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory() && /^\d{8}-\d{6}-\d+$/.test(e.name) &&
    e.name !== current && fs.existsSync(`${dir}/${e.name}/claude-setup/manifest.json`)).map(e => e.name).sort();
  for (const name of dated.slice(0, -4)) {
    try { fs.rmSync(`${dir}/${name}`, { recursive: true }); } catch {}
  }
}

async function main() {
  let lang, onlyDoctor = false, skipPlugins = false, dryRun = false, replace = false;
  const take = [];
  while (options.length) {
    const option = options.shift();
    if (option === '--help') { console.log(usage); return 0; }
    if (option === '--doctor') onlyDoctor = true;
    else if (option === '--dry-run') dryRun = true;
    else if (option === '--replace') replace = true;
    else if (option === '--skip-plugins') skipPlugins = true;
    else if (option === '--lang' || option.startsWith('--lang=')) {
      lang = option === '--lang' ? options.shift() : option.slice('--lang='.length);
      if (!lang) { console.error('--lang needs a value: en or fr'); return 1; }
    } else if (option === '--take' || option.startsWith('--take=')) {
      const names = (option === '--take' ? options.shift() : option.slice('--take='.length))?.split(',') ?? [''];
      const keys = settingKeys(), unknown = names.filter(name => !keys.some(key => covers(name, key)));
      if (unknown.length) {
        console.error(`--take does not know "${unknown.join(', ')}". It takes all, or some of: ${keys.join(', ')}. A name such as env takes all that starts with it.`);
        return 1;
      }
      take.push(...names);
    } else { console.error(`Unknown option: ${option}`); return 1; }
  }
  if (onlyDoctor) { console.log(JSON.stringify(doctor(claudeDir, claude), null, 2)); return 0; }
  if (!has('git')) throw new Action(`install git, ${again}`);
  if (!claude) throw new Action(`install Claude Code${inside} (https://code.claude.com), ${again}`);

  // Status line language: --lang, else keep the previous choice, else ask on a terminal, else English.
  const langFile = `${claudeDir}/statusline/lang`;
  mustBeWritable(langFile);
  if (!lang) {
    if (fs.existsSync(langFile)) lang = fs.readFileSync(langFile, 'utf8').replace(/\s/g, '');
    else if (terminal && !dryRun) lang = await ask('Status line language [en/fr] (en): ');
    lang ||= 'en';
  }
  if (!['en', 'fr'].includes(lang)) { console.error('--lang must be en or fr'); return 1; }

  const revive = `${herdr}/mods/revive/revive.mjs`;

  // Everything that could stop the install midway is checked before the first write.
  const state = `${claudeDir}/claude-setup`, manifestFile = `${state}/manifest.json`, original = `${state}/backups/original`;
  // The first install saves the state before this setup, which no later run touches or removes.
  const first = !fs.existsSync(original) && !fs.existsSync(manifestFile);
  const now = new Date();
  const date = new Date(now - now.getTimezoneOffset() * MINUTE).toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
  const backup = first ? original : `${state}/backups/${date}-${process.pid}`;
  mustBeWritable(`${backup}/settings.json`);
  mustBeWritable(manifestFile);
  const manifest = readManifest(manifestFile);
  const { actions, lines, files } = planFiles({ claudeDir, lang, replace, before: manifest.files });
  const ourScript = files.has('statusline/statusline.sh');
  if (replace) take.push('all');
  let settings = plan(claudeDir, { ourScript, take, before: manifest.settings, first });
  const was = claudePlugins(claudeDir);
  const wanted = skipPlugins ? { record: was.exists ? manifest.plugins : new Map(), todo: [], sources: {} } : planPlugins(was, manifest.plugins);
  const record = { files, settings: settings.record, plugins: wanted.record, marketplaces: manifest.marketplaces.filter(was.knows) };
  for (const { f } of actions) mustBeWritable(`${claudeDir}/${f}`);

  const said = new Set();
  const say = line => { if (line && !said.has(line)) { said.add(line); console.log(line); } };
  const saved = actions.filter(a => fs.existsSync(`${claudeDir}/${a.f}`));
  const changing = first || actions.length > 0 || settings.changed || !!manifest.broken;
  const announceBackup = () => say(`backup: the files this install replaces are in ${dryRun && !first ? path.dirname(backup) : backup}`);
  if (dryRun) console.log('dry run: nothing is written. This is what the install would do and say.');
  for (const { verb, f } of actions) if (dryRun || verb === 'remove') say(`${verb}: ${f}`);
  say(manifest.broken);
  lines.forEach(say);
  say(wanted.said);
  const hadSettings = settings.exists, savesSettings = settings.changed && hadSettings;
  if (dryRun) {
    if (saved.length || savesSettings) announceBackup();
    say(`settings: ${settings.keys.join(', ') || 'no change'}`);
    settings.said.forEach(say);
    if (!skipPlugins) {
      say(`marketplaces: ${Object.keys(wanted.sources).join(', ') || 'none to add'}`);
      say(`plugins: ${wanted.todo.join(', ') || 'none to add'}`);
    }
    if (fs.existsSync(revive)) say("herdr: the install of its revive mod's hooks");
    return 0;
  }

  stopped = 'your files are unchanged, so no backup is kept';
  fs.mkdirSync(claudeDir, { recursive: true });
  // A backup gets its name once complete. It also holds the manifest it goes with.
  const startBackup = folder => {
    fs.mkdirSync(`${folder}/claude-setup`, { recursive: true, mode: 0o700 });
    if (fs.existsSync(manifestFile)) copy(manifestFile, `${folder}/claude-setup/manifest.json`);
  };
  if (changing) {
    unfinishedBackup = `${state}/backups/unfinished`;
    fs.rmSync(unfinishedBackup, { recursive: true, force: true });
    startBackup(unfinishedBackup);
    settings.backup(unfinishedBackup, first);
    for (const { f, theirs } of saved) {
      await breathe();
      fs.mkdirSync(path.dirname(`${unfinishedBackup}/${f}`), { recursive: true, mode: 0o700 });
      copy(`${claudeDir}/${f}`, `${unfinishedBackup}/${f}`);
      // A file of theirs replaced later on: the dated backups are removed in time, the original one is not.
      if (theirs && !first && !fs.existsSync(`${original}/${f}`)) {
        stage(`${original}/${f}`, fs.readFileSync(`${claudeDir}/${f}`), fs.statSync(`${claudeDir}/${f}`).mode & 0o777);
      }
    }
    if (saved.length || savesSettings) announceBackup();
  }
  for (const { f, next, mode } of actions) {
    await breathe();
    if (next) stage(target(`${claudeDir}/${f}`), next, mode);
  }
  let written = manifest.broken ? '' : manifestText(manifest);
  const stageManifest = () => {
    if (manifestText(record) === written) return false;
    written = manifestText(record);
    stage(target(manifestFile), written, 0o600);
    return true;
  };
  const saveManifest = () => { if (stageManifest()) put(staged[staged.length - 1]); };
  stageManifest();
  await breathe();
  if (changing) fs.renameSync(unfinishedBackup, backup);
  unfinishedBackup = '';
  stopped = 'some files may be installed: run ./install.sh again to finish';
  settings.write();
  settings.said.forEach(say);
  const put = ({ tmp, dest }) => fs.renameSync(tmp, dest);
  const removed = actions.filter(a => a.verb === 'remove').map(a => a.f);
  // The instructions move in one step: an error leaves them in CLAUDE.md, never in both places or in none.
  const moved = removed.includes('CLAUDE.md') ? staged.filter(s => s.isNew && s.dest.startsWith(`${claudeDir}/rules/`)) : [];
  try {
    moved.forEach(put);
    if (removed.includes('CLAUDE.md')) fs.rmSync(`${claudeDir}/CLAUDE.md`);
  } catch (e) {
    for (const { dest } of moved) fs.rmSync(dest, { force: true });
    throw e;
  }
  for (const f of removed) fs.rmSync(`${claudeDir}/${f}`, { force: true });
  // The manifest is the last one.
  for (const s of staged) if (!moved.includes(s)) put(s);
  stopped = '';

  // Recorded one by one, so that Ctrl-C loses none. What was there before is not this setup's to remove one day.
  const missing = await installPlugins(wanted.sources, wanted.todo, name => {
    const now = claudePlugins(claudeDir);
    if (was.enabled(name) === undefined && now.enabled(name)) {
      record.plugins.set(name, !was.installed(name) || manifest.plugins.get(name)?.added ? { added: true } : {});
    }
    if (!was.knows(name) && now.knows(name)) record.marketplaces = [...new Set([...record.marketplaces, name])];
    saveManifest();
  });
  // The plugins just installed can make some old hooks useless.
  settings = plan(claudeDir, { ourScript, take, before: record.settings });
  if (settings.changed) {
    // Settings made by this very install are not a state to go back to.
    if (hadSettings) {
      if (!fs.existsSync(backup)) startBackup(backup);
      settings.backup(backup);
      announceBackup();
    }
    settings.write();
    settings.said.forEach(say);
  }
  record.settings = settings.record;
  saveManifest();
  pruneBackups(path.dirname(backup), path.basename(backup));

  // plannotator's plugin hooks call its CLI: the person installs it, this script runs no third-party installer.
  if (!has('plannotator') && settings.enabled('plannotator@plannotator')) {
    console.log(`note: the plannotator plugin needs its CLI. ${process.platform === 'win32'
      ? 'In PowerShell, run: & ([scriptblock]::Create((irm https://plannotator.ai/install.ps1))) -Minimal'
      : 'Run: curl -fsSL https://plannotator.ai/install.sh | bash -s -- --minimal'}`);
  }
  // herdr's revive mod wires its own Claude hooks when the herdr desktop app is here.
  if (fs.existsSync(revive)) {
    await run(process.execPath, [revive, 'install', '--no-shell']).catch(() => console.log('warn: revive hooks not installed'));
  }
  if (!has('rtk')) console.log('note: rtk not found, its hook and rules were skipped (https://github.com/rtk-ai/rtk)');
  for (const l of missing) console.log(l);
  if (missing.length) console.log('Everything else is installed. Run ./install.sh again to try these once more.');
  console.log('done: restart running Claude Code sessions');
  return missing.length ? 1 : 0;
}

try {
  process.exitCode = await main();
} catch (e) {
  // Ctrl-C during the search for a program looks like a missing program: let the signal be handled first.
  await breathe(); await breathe();
  cleanUp();
  if (e instanceof Action) console.log(`ACTION: ${e.message}`);
  else console.error(e.code ? e.message : e);
  process.exitCode = e instanceof Action ? 2 : 1;
}
