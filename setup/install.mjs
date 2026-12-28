// Installs this setup in the person's Claude dir. install.sh finds the programs, then starts it:
// node install.mjs <claude dir> <claude program or ""> <" inside WSL" or ""> <1 on a terminal, or "">
//   <1 when ~/.local/bin is on PATH, or ""> [options]
// Exit codes: 0 done, 1 error, 2 the person must act (last line starts with "ACTION:"), 130 cancelled at a question.
import fs from 'node:fs';
import path from 'node:path';
import { execFile, spawnSync } from 'node:child_process';
import { isDeepStrictEqual, promisify, stripVTControlCharacters } from 'node:util';
import { accountCommands, countTheirs, fileName, fileNames, hasState, isInstalled, manifestText, names, ourScript, ownFiles, planBack, planFiles, readManifest, removeFolders, shippedFile, snapshots, stateOf } from './files.mjs';
import { asking, askLanguage, askMenu, askName, askUpdate, Cancelled, CANCELLED, choose, confirm, showAccount, showDetails, showNew, stopAsking } from './menu.mjs';
import { Action, breaksQuotes, claudePlugins, covers, doctor, forgetPlugin, hadRtk, has, herdr, home, ID, OLD_ID, pinOf, plan, plannotatorCli, plannotatorFiles, planPlugins, plugins as allPlugins, pluginSources,
  pluginsToRemove, quoted, readTheirs, refuseOthers, releaseMarketplaces, removeSettings, restoreSettings, settingKeys, slash, theirSettings, theirsFromBackups } from './merge.mjs';

const [firstDir, claude, inside, terminal, onPath, ...options] = process.argv.slice(2), given = [...options];
// Read before the other options: all the rest is about its Claude dir.
let account;
for (let at; (at = options.findIndex(o => /^--account(=|$)/.test(o))) !== -1;) {
  const [option, name] = options.splice(at, options[at] === '--account' ? 2 : 1);
  account = name ?? option.slice('--account='.length);
}
const NAME = /^[a-z0-9][a-z0-9_-]*$/, claudeDir = account === undefined ? firstDir : `${home}/.claude-${account}`, envDir = process.env.CLAUDE_CONFIG_DIR;
const print = console.log;
// For the programs started from here too.
if (account) process.env.CLAUDE_CONFIG_DIR = claudeDir;
// started: the command that updates this account, in a run that startFor() began.
const started = process.env.VOLCHAN_CODE_STARTED, self = account ? `./install.sh --account ${account}` : started;
if (self) {
  // The commands it tells the person to run would otherwise change the first account.
  const variable = account ? `CLAUDE_CONFIG_DIR=${quoted(claudeDir)} ` : self.replace('./install.sh', '');
  const forAccount = text => (typeof text !== 'string' ? text : text.replaceAll('./install.sh', () => self)
    .replace(/\bclaude plugin (?=[a-z])/g, () => `${variable}claude plugin `));
  for (const out of ['log', 'error']) { const write = console[out]; console[out] = text => write(forAccount(text)); }
}
const again = 'then run ./install.sh again';
// restoring names the backup that the next --restore goes to, when it is not the newest one: that of a restore that stopped, or,
// followed by " uninstall", the state before an uninstall, also when that one ran several times.
let state, manifestFile, theirsFile, backups, original, restoring;
function useState(dir) {
  state = dir; manifestFile = `${state}/manifest.json`; theirsFile = `${state}/theirs.json`;
  backups = `${state}/backups`; original = `${backups}/original`; restoring = `${backups}/restoring`;
}
useState(stateOf(claudeDir));
const { R_OK, W_OK } = fs.constants;
const MINUTE = 60_000;
const usage = `Usage: ./install.sh [options]
Installs this setup, or updates it. What is yours is kept. In a terminal, the first install asks what to do, unless
--take, --replace or --dry-run already says it. When only other accounts have this setup, it asks whether to update them
instead. Without a terminal, it then writes nothing and gives the commands, exit code 2.
  --dry-run        show what would change, write nothing
  --take <names>   take this setup's value for these settings, deleted ones included, after a backup:
                   model,theme or env.PLANNOTATOR_PORT or modelSettings or all. Also for the files you name:
                   commands/tutor.md or skills/create-orchestrator
  --replace        --take all, and the same for the files you also have, changed or deleted; your CLAUDE.md is kept
  --here           install in this config, even when another account has this setup and this one does not
  --lang en|fr     language of the status line
  --skip-plugins   leave the marketplaces and plugins alone
  --restore [id]   go back to the files and settings as they were before the last change, or to this backup:
                   original is the state before the first install. Plugins stay as they are
  --uninstall      remove what this setup added, and put back what it replaced
  --account <name> do any of this for a second account: the folder ~/.claude-<name>, started by the command
                   claude-<name>. a-z, 0-9, - and _ only. The other accounts are not changed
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

// Where a file is, or would be, once every link is followed, also a link to a missing file. links: how many more, for a loop.
function realPath(p, links = 40) {
  const dir = path.dirname(p);
  try { return slash(fs.realpathSync.native(p)); } catch {}
  if (links && isLink(p)) return realPath(slash(path.resolve(realPath(dir), fs.readlinkSync(p))), links - 1);
  return dir === p ? p : `${realPath(dir, links)}/${path.basename(p)}`;
}
// The Claude dirs of the other accounts, with this setup or not. One made by hand can be a link, or have a name such as ~/.claude2.
function otherDirs(...more) {
  const all = (fs.existsSync(home) ? fs.readdirSync(home) : []).filter(n => n.startsWith('.claude')).sort().map(n => `${home}/${n}`);
  const used = all.filter(dir => dir === `${home}/.claude` || ['.claude.json', ID, OLD_ID].some(f => fs.existsSync(`${dir}/${f}`)));
  return [...more, ...used].filter(dir => realPath(dir) !== realPath(claudeDir));
}
// Accounts made by hand can share files through links: a write in one would change the other.
function refuseShared(file) {
  if (!account || !file.startsWith(`${claudeDir}/`)) return;
  const at = file.slice(claudeDir.length), real = realPath(file), linked = real !== realPath(claudeDir) + at;
  // Of an account in the home itself, only the same file or folder: the rest of the home is not its own.
  const within = dir => `${realPath(dir)}/${realPath(dir) === realPath(home) ? `${at.split('/')[1]}/` : ''}`;
  const other = otherDirs(firstDir).find(dir => (linked && real.startsWith(within(dir))) || real === realPath(dir + at));
  if (other) throw new Action(`${file} is shared with ${other} through a link, so both accounts would change: replace the link with a copy${at.startsWith('/plugins/') ? ', or add --skip-plugins' : ''}, then run the same command again`);
}

function mustBeWritable(file) {
  refuseShared(file);
  let p = target(file);
  if (fs.existsSync(p) && !(fs.statSync(p).isFile() && can(p, R_OK | W_OK))) {
    refuseOthers(claudeDir, p);
    throw new Action(`${p} must be a file you can read and write: fix it or move it away, ${again}`);
  }
  // A missing Windows drive is its own parent.
  do p = path.dirname(p); while (!fs.existsSync(p) && !isLink(p) && p !== path.dirname(p));
  if (!(fs.existsSync(p) && fs.statSync(p).isDirectory() && can(p, W_OK))) {
    refuseOthers(claudeDir, p);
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

// New files are made next to the old ones, then renamed: a full disk or Ctrl-C before that leaves the person's files as
// they were.
const staged = [], newFolders = [];
let stopped = '', unfinishedBackup = '', task = 'install', command = './install.sh';
// exact: the file gets these rights, whatever those of the file it replaces and the umask.
function stage(dest, data, mode, exact) {
  const tmp = `${dest}.${ID}-tmp`, isNew = !fs.existsSync(dest);
  staged.push({ tmp, dest, isNew });
  for (let d = path.dirname(dest); !fs.existsSync(d) && d !== path.dirname(d); d = path.dirname(d)) newFolders.push(d);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.rmSync(tmp, { force: true });
  // The first copy gives the new file the rights of the one it replaces.
  if (!isNew) { copy(dest, tmp); if (exact) fs.chmodSync(tmp, 0o600); }
  fs.writeFileSync(tmp, data, { mode });
  if (exact) fs.chmodSync(tmp, mode);
}
const put = ({ tmp, dest }) => fs.renameSync(tmp, dest);
// What a killed run left under the old name of this setup, only next to a file that this setup writes.
function removeOldTemps(commands) {
  const inDir = [...names, 'settings.json'].flatMap(f => [`${claudeDir}/${f}`, `${original}/${f}`]);
  for (const file of [...inDir, manifestFile, theirsFile, ...commands.map(c => c.file)]) {
    const tmp = `${realPath(file)}.${OLD_ID}-tmp`;
    // refuseShared: one that another account shares stays.
    try { if (fs.lstatSync(tmp).isFile()) { refuseShared(file); fs.rmSync(tmp); } } catch {}
  }
}
// Stages a file of the record when what it says changes.
function stageText(file, text) {
  try { if (isDeepStrictEqual(JSON.parse(fs.readFileSync(file, 'utf8')), JSON.parse(text))) return null; } catch {}
  stage(target(file), text, 0o600, true);
  return staged[staged.length - 1];
}
// What puts back a state of Claude Code's plugins that is only right between two commands.
const undos = new Set();
function cleanUp() {
  for (const undo of undos) try { undo(); } catch {}
  undos.clear();
  for (const { tmp } of staged) fs.rmSync(tmp, { force: true });
  if (unfinishedBackup) fs.rmSync(unfinishedBackup, { recursive: true, force: true });
  // Those that got no file.
  for (const d of newFolders.sort((a, b) => b.length - a.length)) try { fs.rmdirSync(d); } catch {}
  if (stopped) console.error(`error: the ${task} stopped before the end, ${stopped}`);
}
for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) {
  process.on(signal, () => { if (asking()) console.error(`\n${CANCELLED}`); cleanUp(); process.exit(code); });
}

// A link could lead to another account, and a folder may belong to another program, such as ~/.claude-mem.
function checkAccountDir(claudeDir) {
  const stat = fs.lstatSync(claudeDir, { throwIfNoEntry: false }), other = 'choose another name for the account';
  if (!stat) return;
  if (!stat.isDirectory()) throw new Action(`${claudeDir} is a ${stat.isSymbolicLink() ? 'link' : 'file'}, and an account needs a folder of its own: ${other}, or move it away and run the same command again`);
  const files = fs.readdirSync(claudeDir).filter(f => f !== '.DS_Store');
  if (files.length && !['.claude.json', ID, OLD_ID].some(f => files.includes(f))) {
    throw new Action(`${claudeDir} holds files, but nothing says that Claude Code uses it: ${other}. If it is an account of yours, start it once with CLAUDE_CONFIG_DIR=${quoted(claudeDir)} claude, then run the same command again`);
  }
}

const hasSetup = dir => { let files = new Map(); try { ({ files } = readManifest(`${stateOf(dir)}/manifest.json`)); } catch {} return isInstalled(dir, files); };
// The other accounts with this setup, each with the command that updates it. Only those that --account can start have a name.
function accountsWithSetup() {
  const known = dir => {
    const end = dir.slice(`${home}/.claude`.length), name = end.slice(1).toLowerCase(), small = `${home}/.claude-${name}`;
    if (!end) return { dir, update: `${envDir ? 'env -u CLAUDE_CONFIG_DIR ' : ''}./install.sh` };
    // --account takes no link and no other name.
    if (end[0] !== '-' || !NAME.test(name) || isLink(dir)) return null;
    // It takes no upper case either, but where the disk ignores the case it finds ~/.claude-Work as work.
    if (!isLink(small) && realPath(small) === realPath(dir)) return { dir, name, update: `./install.sh --account ${name}` };
    return { dir, update: `CLAUDE_CONFIG_DIR=${quoted(dir)} ./install.sh` };
  };
  return otherDirs().map(known).filter(a => a && hasSetup(a.dir));
}
// The lines that name them, but not in a run that startFor() began: it is one of several.
function otherAccounts() {
  const lines = started ? [] : accountsWithSetup().map(({ dir, update }) => `  ${dir}: ${update}`);
  return lines.length ? ['note: this setup is also in other accounts, which this run does not change. To update them:', ...lines] : [];
}

// Gives the folder of the record and the backups its new name, in one step: a stop leaves it whole, under one name or the other. Of a
// link, only the link gets it. Returns the folder in use from then on.
function moveState(dryRun) {
  const now = `${claudeDir}/${ID}`, old = `${claudeDir}/${OLD_ID}`;
  if (state === old) {
    // Renamed, the files this run still has to read would be gone.
    if (realPath(slash(process.argv[1])).startsWith(`${realPath(old)}/`)) {
      console.log(`note: ${old} keeps its name, because this copy of the setup is in it`);
      return old;
    }
    // A rename only takes the place of an empty folder. One that cannot be read counts as full.
    let taken = isLink(now);
    try { taken ||= fs.readdirSync(now).length > 0; } catch (e) { taken = e.code !== 'ENOENT'; }
    if (taken) {
      console.log(`note: ${old} keeps its name and is used as it is, because there is already a ${now}, which this setup leaves alone. Move that one away if you want the next run to rename ${old}`);
      return old;
    }
    // A container refuses it for a folder of its image, Windows while a file of the folder is open.
    try { if (!dryRun) fs.renameSync(old, now); } catch (e) {
      console.log(`note: ${old} could not be renamed to ${ID} (${e.code}). It is used as it is, and the next run tries again`);
      return old;
    }
    console.log(`move: ${OLD_ID}/ to ${ID}/, with your backups`);
    if (!dryRun) useState(now);
  } else if (hasState(old) && realPath(old) !== realPath(now)) console.log(`note: ${old} is not used, ${now} is. An older copy of this setup may have made it: delete it if you need none of its backups`);
  return now;
}

function run(program, args) {
  const child = promisify(execFile)(program, args, { maxBuffer: 1e8 });
  child.child.stdin.end();
  return child;
}

// Through bash: on Windows `claude` can be a shell script.
const CLAUDE = ['-c', 'exec "$0" "$@"', claude];
// A marketplace at a commit comes with its whole history: more than the two minutes Claude Code gives it on a slow network.
process.env.CLAUDE_CODE_PLUGIN_GIT_TIMEOUT_MS ??= '300000';
// Claude Code adds a marketplace at a commit since 2.1.324. In 2.1.352, the oldest one checked, two commands at once are safe: they
// lock the files they share.
const PINS_SINCE = [2, 1, 324], LOCKS_SINCE = [2, 1, 352];
let version;
// unknown: the answer when the version cannot be read.
function claudeSince(wanted, unknown) {
  version ??= /(\d+)\.(\d+)\.(\d+)/.exec(spawnSync('bash', [...CLAUDE, '--version'], { encoding: 'utf8', input: '' }).stdout)?.slice(1).map(Number) ?? [];
  const at = version.findIndex((n, i) => n !== wanted[i]);
  return version.length ? at < 0 || version[at] > wanted[at] : unknown;
}
const takesPins = () => claudeSince(PINS_SINCE, true);

// Runs `claude plugin …` and gives why it failed, or nothing.
async function claudePlugin(...args) {
  try {
    await run('bash', [...CLAUDE, 'plugin', ...args]);
  } catch (e) {
    const lines = stripVTControlCharacters(`${e.stderr ?? ''}\n${e.stdout ?? ''}`).split(/[\r\n]+/).filter(l => l.trim());
    const line = lines.find(l => /✘|fail|error|fatal|denied|not found/i.test(l)) ?? lines[0] ?? `no reason given (exit code ${e.code})`;
    // git's configuration and the proxy address may hold a password or a token.
    return line.replace(/^.*✘/, '').replace(/\/\/[^/\s]*@/g, '//').replace(/[^\s/'"]+:[^\s/'"]+@/g, '')
      .replace(/authorization: *(\w+ +)?\S+|\b(gh[a-z]_|github_pat_|glpat-|sk-)[\w-]+|(?<=[?&][^=\s]*=)[^&\s'"]+/gi, '***')
      .replace(/[\x00-\x1f\x7f-\x9f]/g, '').trim().slice(0, 500);
  }
}

// Brings an installed plugin to the commit of its marketplace. The one that is there stays until then, also after a failure.
async function updatePlugin(name, commit) {
  const isDone = () => claudePlugins(claudeDir).commit(name) === commit;
  const refused = await claudePlugin('update', name, '--scope', 'user');
  if (isDone()) return;
  // Before 2.1.358, an update leaves alone a plugin whose version has the same name in both commits.
  const undo = forgetPlugin(claudeDir, name);
  undos.add(undo);
  const reason = await claudePlugin('install', name, '--scope', 'user');
  undo();
  undos.delete(undo);
  if (!isDone()) return reason ?? refused ?? `not at the commit ${commit.slice(0, 7)}`;
}

// Gives the lines that say what failed. What fails is tried again once at the end, but not when that would only make the
// person wait: without network a single marketplace can take four minutes to give up.
// done: called after each success.
async function installPlugins({ sources, moves, todo, updates }, done) {
  const failed = new Map(), names = Object.keys(sources), marketplaceOf = p => p.slice(p.lastIndexOf('@') + 1);
  const finished = new Set();
  const attempt = async name => {
    const start = Date.now(), source = sources[name], isNew = !moves.includes(name) && !updates.includes(name);
    let reason;
    if (source) {
      reason = await claudePlugin('marketplace', 'add', source);
      if (reason && !pinOf(name)) {
        // Older Claude Code versions refuse to add a marketplace they already have.
        const update = await claudePlugin('marketplace', 'update', name);
        reason = update && (/already/i.test(reason) ? update : reason);
      }
    } else {
      const from = marketplaceOf(name), commit = pinOf(from);
      if (isNew) reason = await claudePlugin('install', name, '--scope', 'user');
      // An install leaves one that was already there as it is.
      const now = commit && !reason && claudePlugins(claudeDir);
      if (now && now.installed(name) && now.commit(name) !== commit && now.source(from).onDisk?.ref === commit) reason = await updatePlugin(name, commit);
    }
    if (reason) { failed.set(name, { reason: isNew ? reason : `${reason} (the version you had stays)`, tried: true, slow: Date.now() - start > MINUTE }); return; }
    failed.delete(name);
    finished.add(name);
    done(name);
    if (!source && isNew) console.log(`plugin ${name}`);
  };
  const line = ([name, { reason }]) => `  ${name}: ${reason}`;
  const isDown = () => {
    const all = [...failed.values()].filter(f => f.tried), slow = all.filter(f => f.slow).length;
    return finished.size ? slow > 1 : slow > 0 || all.length > 2;
  };
  const noMarketplace = name => name.includes('@') && failed.has(marketplaceOf(name));

  const release = moves.length + updates.length ? releaseMarketplaces(claudeDir, moves, updates) : () => {};
  undos.add(release);
  // Two marketplaces at a time, and the plugins of those that are there meanwhile: one of them takes longer than all the rest.
  const next = [...names], pending = new Set(names), together = names.length > 1 && claudeSince(LOCKS_SINCE, false);
  const add = async () => { while (next.length && !isDown()) { const name = next.shift(); await attempt(name); pending.delete(name); } };
  const adding = Promise.all(together ? [add(), add()] : [add()]).then(() => pending.clear());
  if (!together) await adding;
  for (const left = [...updates, ...todo]; left.length && !isDown();) {
    const at = left.findIndex(p => !pending.has(marketplaceOf(p)));
    if (at < 0) { await Promise.race([adding, new Promise(r => setTimeout(r, 100))]); continue; }
    const [name] = left.splice(at, 1);
    // From an older copy of its marketplace, it would not be at the commit.
    if (noMarketplace(name) && pinOf(marketplaceOf(name))) failed.set(name, { reason: 'its marketplace is missing' });
    else await attempt(name);
  }
  await adding;

  const down = isDown(), deadline = Date.now() + MINUTE;
  for (const [name, { slow }] of down ? [] : [...failed]) {
    if (!slow && !noMarketplace(name) && Date.now() < deadline) await attempt(name);
  }
  release();
  undos.delete(release);
  const moved = [...new Set([...moves, ...updates].filter(name => finished.has(name)).map(marketplaceOf))], count = updates.filter(p => finished.has(p)).length;
  if (moved.length) console.log(`plugins: now at the commits this setup reviewed: ${moved.join(', ')}${count ? ` (${count} updated)` : ''}`);
  if (down) return ['not installed: the network looks down, so the marketplaces and plugins after these were not tried.', ...[...failed].filter(([, f]) => f.tried).map(line)];
  if (!failed.size) return [];
  const lines = ['not installed:'];
  for (const entry of failed) {
    if (noMarketplace(entry[0])) continue;
    lines.push(line(entry));
    const without = [...failed.keys()].filter(name => name.endsWith(`@${entry[0]}`) && !updates.includes(name));
    if (without.length) lines.push(`    and its plugins: ${without.join(', ')}`);
  }
  return lines;
}

const DATED = /^\d{8}-\d{6}-\d+$/;
const holds = (id, f) => fs.existsSync(`${backups}/${id}/${f}`), recordOf = (id, f) => `${stateOf(`${backups}/${id}`)}/${f}`;
// The name that the `original` of the same install would have as a dated backup. Older versions did not write it.
const madeOf = id => { try { return JSON.parse(fs.readFileSync(recordOf(id, 'theirs.json'), 'utf8')).made ?? ''; } catch { return ''; } };
// Only a plain file is ours: a link is not followed, and a folder of the person stays.
const marked = () => { try { return fs.lstatSync(restoring).isFile() ? fs.readFileSync(restoring, 'utf8').trim().split(' ') : []; } catch { return []; } };
function mark(text) {
  if (fs.lstatSync(restoring, { throwIfNoEntry: false })?.isDirectory()) return;
  fs.rmSync(restoring, { force: true });
  if (text) fs.writeFileSync(restoring, text);
}
// The backups to go back to, oldest first. `original` is the state before the first install and `original-<id>` the one of an
// install that ended with this backup. Dated ones from before the manifest only hold a part of what was there.
function history() {
  const all = folders().filter(id => !isMoved(id)).sort();
  const dated = all.filter(id => DATED.test(id) && ['manifest.json', 'theirs.json'].some(f => fs.existsSync(recordOf(id, f))));
  const ended = all.filter(id => /^original-/.test(id) && DATED.test(id.slice(9)));
  return { all, dated, ended, original: all.includes('original'), made: madeOf('original') };
}
// The dated ones that have no record.
const looseOf = (all, dated) => all.filter(id => DATED.test(id) && !dated.includes(id));
// Gives a backup another name. A container refuses to rename a folder of its image: it is copied, then removed. This file in it
// says that the copy is complete: from then on the folder counts for nothing, also once empty, and only has to go.
const [MOVED, OLD_MOVED] = [ID, OLD_ID].map(name => `${name}-moved`);
const folders = () => (fs.existsSync(backups) ? fs.readdirSync(backups, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name) : []);
function isMoved(id) {
  if (id !== 'original' && !(id.startsWith('original-') && DATED.test(id.slice(9)))) return false;
  const files = fs.readdirSync(`${backups}/${id}`);
  return !files.length || files.includes(MOVED) || files.includes(OLD_MOVED);
}
function move(a, b) {
  if (!fs.existsSync(`${backups}/${a}`) || fs.existsSync(`${backups}/${b}`)) return;
  try { fs.renameSync(`${backups}/${a}`, `${backups}/${b}`); return; } catch (e) { if (e.code !== 'EXDEV') throw e; }
  unfinishedBackup = `${backups}/unfinished`;
  copyTree(`${backups}/${a}`, unfinishedBackup);
  fs.renameSync(unfinishedBackup, `${backups}/${b}`);
  unfinishedBackup = '';
  fs.writeFileSync(`${backups}/${a}/${MOVED}`, '');
  removeMoved();
}
function copyTree(from, to) {
  const s = fs.lstatSync(from);
  if (s.isSymbolicLink()) fs.symlinkSync(fs.readlinkSync(from), to);
  else if (!s.isDirectory()) copy(from, to);
  else {
    fs.mkdirSync(to, { mode: 0o700 });
    for (const f of fs.readdirSync(from)) copyTree(`${from}/${f}`, `${to}/${f}`);
    fs.chmodSync(to, s.mode);
  }
}
function removeMoved() {
  for (const id of folders().filter(isMoved)) {
    for (const f of fs.readdirSync(`${backups}/${id}`)) if (![MOVED, OLD_MOVED].includes(f)) fs.rmSync(`${backups}/${id}/${f}`, { recursive: true });
    fs.rmSync(`${backups}/${id}`, { recursive: true });
  }
}

// Later than every backup there is, also in the same second or when the clock goes back.
function newId({ all, made }) {
  const ids = [...all.filter(id => DATED.test(id)), ...(DATED.test(made) ? [made] : [])];
  const at = time => new Date(time - new Date(time).getTimezoneOffset() * MINUTE).toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
  let time = Math.floor(Date.now() / 1000) * 1000;
  // ponytail: gives up after a day, for a folder dated in the future.
  for (let i = 0; i < 86400 && ids.some(id => id.slice(0, 15) >= at(time)); i++) time += 1000;
  return `${at(time)}-${process.pid}`;
}

// A backup gets its name once complete. It holds the state before this run: the files of this setup and those that change,
// settings.json, and the record they go with.
async function makeBackup(folder, { files, settings, theirs, made = madeOf('original') }) {
  fs.mkdirSync(`${folder}/${ID}`, { recursive: true, mode: 0o700 });
  if (fs.existsSync(manifestFile)) copy(manifestFile, `${folder}/${ID}/manifest.json`);
  fs.writeFileSync(`${folder}/${ID}/theirs.json`, theirsText({ ...theirs, made }), { mode: 0o600 });
  settings.backup(folder);
  for (const f of new Set(files)) {
    await breathe();
    if (!fs.existsSync(`${claudeDir}/${f}`)) continue;
    fs.mkdirSync(path.dirname(`${folder}/${f}`), { recursive: true, mode: 0o700 });
    copy(`${claudeDir}/${f}`, `${folder}/${f}`);
  }
}
// made: only in the backups, see madeOf.
const theirsText = ({ settings, hooks, wrote, folders, made }) => JSON.stringify({ settings, hooks, wrote, folders, made }, null, 2) + '\n';

// What this setup wrote and what was there before, from its record, or from the backups for an install without theirs.json.
function readRecord(fresh, manifest) {
  const { all, dated, original: hasOriginal } = history();
  const own = ourScript(claudeDir, manifest.files);
  const how = { ourScript: own, untracked: !fs.existsSync(manifestFile), theirRtk: hadRtk(claudeDir, looseOf(all, dated).map(id => `${backups}/${id}`)),
    plugins: [...manifest.plugins].filter(([, p]) => p?.added).map(([p]) => p), marketplaces: manifest.marketplaces };
  let theirs = fresh ? {} : readTheirs(theirsFile);
  if (!theirs) {
    const saved = (id, files, before, untracked) => ({ before, untracked, file: holds(id, 'settings.json') ? `${backups}/${id}/settings.json` : null,
      // Not a script of the person that a later run replaced.
      ourScript: script => own(script) && (!holds(id, script) || ownFiles(`${backups}/${id}`, files).includes(script)) });
    theirs = theirsFromBackups(claudeDir, [
      // Without settings.json, `original` says that there was none, or, over an older install, that it did not change.
      ...(hasOriginal && (holds('original', 'settings.json') || !olderFiles('original')) ? [saved('original', new Map(), new Map(), true)] : []),
      ...dated.filter(id => holds(id, 'settings.json')).map(id => {
        const { files, settings } = readManifest(recordOf(id, 'manifest.json'));
        return saved(id, files, settings);
      }),
    ], how);
  }
  return { theirs: { ...theirs, settings: theirSettings(claudeDir, theirs, manifest.settings, how) }, how };
}
// The manifest. An uninstall that stopped at its very end left the record from before it: that one is finished first, so that no
// backup holds it, and only names the plugins of this setup that are still there.
function manifestNow(past, dryRun) {
  const manifest = readManifest(manifestFile), { files, settings, plugins } = manifest, [goal, byUninstall] = marked();
  if (!byUninstall || past.original || !(files.size + settings.size) || !past.ended.some(e => e.slice(9) >= goal)) return manifest;
  const { installed, knows } = claudePlugins(claudeDir), theirs = readTheirs(theirsFile);
  files.clear();
  settings.clear();
  for (const [p, was] of [...plugins]) if (!was?.added || !installed(p)) plugins.delete(p);
  manifest.marketplaces = manifest.marketplaces.filter(knows);
  if (dryRun) return manifest;
  // The manifest is the last one: until then this starts again.
  if (theirs) fs.writeFileSync(theirsFile, theirsText({ settings: theirs.settings, wrote: {}, folders: [] }));
  fs.writeFileSync(manifestFile, manifestText(manifest));
  return manifest;
}
// Whether this backup was made over an install from before the manifest: it then holds files of this setup.
const olderFiles = id => isInstalled(`${backups}/${id}`, new Map());
// The backup from before the first install, and whether that one ran over an install from before the manifest, as far as is known.
const startOf = past => (past.original ? 'original' : past.ended[past.ended.length - 1]);
const startedOver = past => !startOf(past) || olderFiles(startOf(past));

// Keeps the 5 newest dated backups, the one of this run included. Those without a record are older than it and may hold
// the only copy of a file of the person: they stay, like `original`, the one that --restore goes to and anything else.
function pruneBackups(current) {
  if (!fs.existsSync(`${backups}/${current}`)) return;
  const [goal] = marked();
  for (const id of history().dated.filter(id => id !== current && id !== goal).slice(0, -4)) {
    try { fs.rmSync(`${backups}/${id}`, { recursive: true }); } catch {}
  }
}

function sayer() {
  const said = new Set();
  return line => { if (line && !said.has(line)) { said.add(line); console.log(line); } };
}

// Uninstalls the plugins, then the marketplaces. Gives the lines that say what failed.
async function removePlugins({ plugins, marketplaces }) {
  const failed = [];
  for (const p of plugins) {
    const reason = await claudePlugin('uninstall', p, '--scope', 'user');
    if (reason && claudePlugins(claudeDir).installed(p)) failed.push([p, reason]);
  }
  for (const m of marketplaces) {
    // Without its marketplace, a plugin that failed could not be tried again.
    if (failed.some(([p]) => p.endsWith(`@${m}`))) continue;
    const reason = await claudePlugin('marketplace', 'remove', m);
    if (reason && claudePlugins(claudeDir).knows(m)) failed.push([m, reason]);
  }
  return failed.map(([name, reason]) => `  ${name}: ${reason}`);
}

// Uninstall, or restore when `restore` is a backup's name or "" for the newest one.
async function goBack({ restore, dryRun, skipPlugins }) {
  const uninstall = restore === undefined, say = sayer();
  const past = history(), manifest = uninstall ? readManifest(manifestFile) : manifestNow(past, dryRun), id = newId(past);
  const { theirs, how } = readRecord(false, manifest);
  const [goal, byUninstall] = marked();
  const commands = uninstall && account ? accountCommands(account).files : [], ourCommands = commands.filter(c => c.state === 'ours');
  const sayCommands = () => { for (const { file, state } of commands) say({ ours: `remove: ${file}`, changed: `kept: ${file}, which you changed` }[state]); };
  const removeCommands = () => ourCommands.forEach(({ file }) => fs.rmSync(file, { force: true }));
  for (const { file } of ourCommands) mustBeWritable(file);
  let from = restore, to, fromSettings, own;
  if (!uninstall) {
    const last = past.dated[past.dated.length - 1], ids = [...past.dated, ...past.ended, ...(past.original ? ['original'] : [])].reverse();
    if (!from && (ids.includes(goal) || (goal === 'original' && past.ended.length))) from = goal;
    from ||= past.original && (!last || past.made > last) ? 'original' : last;
    // An uninstall, or a restore that stopped at its very end, gave it another name.
    if (from === 'original' && !past.original) from = past.ended[past.ended.length - 1] ?? from;
    if (!ids.length) { console.error(`There is no backup to go back to in ${backups}`); return 1; }
    // By the time of the state they hold.
    const time = id => (DATED.test(id) ? id : madeOf(id));
    ids.sort((a, b) => (time(a) < time(b) ? 1 : time(a) > time(b) ? -1 : 0));
    if (!ids.includes(from)) { console.error(`There is no backup named "${from}". Those there are, newest first:\n${ids.map(i => `  ${i}`).join('\n')}`); return 1; }
    const dir = `${backups}/${from}`, recorded = recordOf(from, 'manifest.json'), saved = recordOf(from, 'theirs.json'), record = readManifest(recorded);
    const tracked = fs.existsSync(recorded), full = fs.existsSync(saved);
    const file = p => (fs.existsSync(p) && fs.statSync(p).isFile() ? p : undefined);
    // Backups made before theirs.json only hold what their run changed: the rest is in a later one, or did not change.
    // No version without a manifest had rules/: with its CLAUDE.md, Claude Code would load the instructions twice.
    const was = f => !full && (tracked ? f === 'settings.json' || record.files.has(f) : olderFiles(from) && !f.startsWith('rules/'));
    const later = full ? [] : past.dated.filter(d => !DATED.test(from) || d > from).map(d => `${backups}/${d}`);
    const find = f => file(`${dir}/${f}`) ?? (was(f) ? later.map(d => file(`${d}/${f}`)).find(Boolean) : undefined);
    to = { dir, files: record.files, settings: record.settings, find, leaves: was };
    fromSettings = find('settings.json') ?? (was('settings.json') ? undefined : null);
    to.theirs = full ? readTheirs(saved) : null;
    // Before an install, or after an uninstall, whose manifest can still name plugins.
    to.clean = !record.files.size && !record.settings.size && !Object.keys(to.theirs?.wrote ?? {}).length;
    // Each install has its own `original`.
    if (!to.clean && !(past.original && past.made === madeOf(from))) own = past.ended.find(id => madeOf(id) === madeOf(from));
  }

  const loose = looseOf(past.all, past.dated);
  const { actions, lines } = planBack({ claudeDir, before: manifest.files, originals: ['original', ...loose].map(d => `${backups}/${d}`), to });
  const start = startOf(past), older = startedOver(past), recorded = !older && madeOf(start) !== '';
  const planSettings = (plugins, marketplaces) => (uninstall
    ? removeSettings(claudeDir, theirs, manifest.settings, { ...how, plugins, marketplaces }, `${backups}/${start}/settings.json`, { recorded, older }) : restoreSettings(claudeDir, fromSettings));
  let settings = planSettings([], []);
  for (const f of [...actions.map(a => a.f), ...(settings.changed ? ['settings.json'] : [])]) mustBeWritable(`${claudeDir}/${f}`);
  for (const file of [manifestFile, theirsFile, `${original}/settings.json`]) mustBeWritable(file);
  const written = uninstall ? snapshots(claudeDir) : [];
  const present = claudePlugins(claudeDir), leaving = pluginsToRemove(present, manifest), hasPlugins = leaving.plugins.length + leaving.marketplaces.length > 0;
  const removesPlugins = uninstall && !skipPlugins && hasPlugins, byHand = removesPlugins && !claude;
  const installed = manifest.files.size + manifest.settings.size > 0;
  if (!actions.length && !settings.changed && !written.length && !removesPlugins && !(uninstall ? installed || manifest.broken : own || (goal && (!byUninstall || goal === from)))) {
    sayCommands();
    say(uninstall ? `nothing ${ourCommands.length ? 'else ' : ''}to remove: this setup is not installed in ${claudeDir}` : `nothing to restore: your files and settings are as they were before ${from}`);
    if (uninstall && hasPlugins) say(`note: its plugins and marketplaces are still there: ${[...leaving.plugins, ...leaving.marketplaces].join(', ')}. Run ./install.sh --uninstall without --skip-plugins to remove them`);
    if (!dryRun) removeCommands();
    // The person removed the last plugins, or an uninstall stopped at its very end.
    if (uninstall && !dryRun && !hasPlugins && !leaving.needed.length) for (const f of [manifestFile, theirsFile]) fs.rmSync(f, { force: true });
    return 0;
  }

  if (dryRun) console.log(`dry run: nothing is written. This is what the ${task} would do and say.`);
  const folder = moveState(dryRun);
  if (!uninstall) say(`restore: the state saved in ${folder}/backups/${from}`);
  const backup = `${backups}/${id}`;
  for (const { verb, f } of actions) say(`${verb}: ${f}`);
  lines.forEach(say);
  sayCommands();
  if (uninstall) {
    // Claude Code takes its plugins out of settings.json itself.
    const end = removesPlugins && !byHand ? planSettings(leaving.plugins, leaving.marketplaces) : settings;
    if (settings.keys.length) say(`settings: removed, or set back to your value: ${settings.keys.join(', ')}`);
    if (settings.unsure.length) say(`kept: settings that an earlier version of this setup may have added: ${settings.unsure.join(', ')}. Delete them from settings.json if you do not want them`);
    if (end.goes) say('remove: settings.json, which this setup made');
    const sessions = written.filter(f => f.includes('/')).length;
    if (written.length > sessions) say('remove: statusline-input.json');
    if (sessions) say(`remove: ${sessions} status line snapshot${sessions > 1 ? 's' : ''} in statusline-sessions/`);
    if (fs.existsSync(`${claudeDir}/plugins/claude-hud`)) say('kept: plugins/claude-hud/, which the status line and the claude-hud plugin both write');
    if (byHand) {
      say('not removed, because claude was not found. Once it is there, run ./install.sh --uninstall again, or these commands:');
      for (const p of leaving.plugins) say(`  claude plugin uninstall ${p}`);
      for (const m of leaving.marketplaces) say(`  claude plugin marketplace remove ${m}`);
    } else if (removesPlugins) {
      if (leaving.plugins.length) say(`plugins: remove ${leaving.plugins.join(', ')}`);
      if (leaving.marketplaces.length) say(`marketplaces: remove ${leaving.marketplaces.join(', ')}`);
    } else if (hasPlugins) say(`note: the plugins and marketplaces of this setup stay: ${[...leaving.plugins, ...leaving.marketplaces].join(', ')}`);
    if (!skipPlugins && leaving.needed.length) say(`kept: marketplaces that your other plugins need: ${leaving.needed.join(', ')}`);
    if (settings.oldLine) say(`note: your own status line, which an earlier version of this setup replaced, is in ${settings.oldLine}. To have it back, copy "statusLine" from there to settings.json`);
    if (settings.had) {
      const { enabledPlugins, extraKnownMarketplaces } = settings.had, unknown = (names, had) => names.filter(name => !Object.hasOwn(had ?? {}, name)).join(', ');
      const others = unknown(leaving.others, enabledPlugins), sources = unknown(leaving.otherMarketplaces, extraKnownMarketplaces), files = older ? plannotatorFiles(claudeDir, present).join(', ') : '';
      if (others) say(`kept: plugins that an earlier version of this setup may have added: ${others}. To remove one, run: claude plugin uninstall <name>`);
      if (sources) say(`kept: marketplaces that an earlier version of this setup may have added: ${sources}. To remove one and all its plugins, yours too, run: claude plugin marketplace remove <name>`);
      if (files) say(`kept: what plannotator's own installer added, which an earlier version of this setup may have run: ${files}`);
    }
    const revive = `${herdr}/mods/revive/revive.mjs`;
    // Its own uninstall also takes them out of ~/.claude.
    if (fs.existsSync(revive)) say(`note: the hooks of herdr's revive mod stay. To remove them, ${account ? 'delete those that run revive.mjs from settings.json' : `run: node "${revive}" uninstall`}`);
    if (account) say(`kept: ${claudeDir}, with its history and its login`);
  } else {
    say(settings.changed ? `${settings.goes ? 'remove' : 'restore'}: settings.json` : '');
    say('note: plugins and marketplaces are not touched');
  }
  if (dryRun) return 0;

  stopped = 'your files are unchanged, so no backup is kept';
  unfinishedBackup = `${backups}/unfinished`;
  fs.rmSync(unfinishedBackup, { recursive: true, force: true });
  removeMoved();
  removeOldTemps(commands);
  await makeBackup(unfinishedBackup, { files: [...ownFiles(claudeDir, manifest.files), ...actions.map(a => a.f)], settings, theirs });
  for (const { f, next, mode, exact } of actions) {
    await breathe();
    if (next) stage(target(`${claudeDir}/${f}`), next, mode, exact);
  }
  // Started again, an uninstall keeps the name of the backup its first attempt made.
  if (!uninstall) mark(from);
  else if (!byUninstall || !past.dated.includes(goal)) mark(`${id} uninstall`);
  await breathe();
  fs.renameSync(unfinishedBackup, backup);
  unfinishedBackup = '';
  stopped = `some files may be ${uninstall ? 'removed' : 'restored'}: run ${command} again to finish`;
  // settings.json changes when the scripts it ran and those it will run are both there.
  staged.forEach(put);
  settings.write();
  for (const { verb, f } of actions) if (verb === 'remove') fs.rmSync(`${claudeDir}/${f}`, { force: true });
  if (uninstall) {
    // Listed again: a refresh may have ended since, and none writes once its script is gone.
    for (const f of snapshots(claudeDir)) fs.rmSync(`${claudeDir}/${f}`, { force: true });
    try { fs.rmdirSync(`${claudeDir}/statusline-sessions`); } catch {}
  }
  removeFolders(claudeDir, theirs.folders).forEach(say);
  removeCommands();

  let missing = [];
  if (removesPlugins && !byHand) {
    missing = await removePlugins(leaving);
    const now = claudePlugins(claudeDir);
    settings = planSettings(leaving.plugins.filter(p => !now.installed(p)), leaving.marketplaces.filter(m => !now.knows(m)));
    settings.write();
  }

  // The record of what is there now. The plugins that are left can still be removed later on.
  const now = claudePlugins(claudeDir), record = to
    ? { files: to.files, settings: to.settings, plugins: manifest.plugins, marketplaces: manifest.marketplaces, pins: manifest.pins }
    : { files: new Map(), settings: new Map(), plugins: new Map(leaving.plugins.filter(now.installed).map(p => [p, { added: true }])),
      marketplaces: [...leaving.marketplaces, ...leaving.needed].filter(now.knows), pins: manifest.pins };
  const keeps = record.files.size + record.settings.size + record.plugins.size + record.marketplaces.length > 0;
  if (uninstall) move('original', `original-${id}`);
  const nextTheirs = to ? (to.clean && !keeps ? null : to.theirs) : keeps ? { settings: theirs.settings, wrote: {}, folders: [] } : null;
  // Without a manifest the uninstall is done: a theirs.json that an error leaves here is not read again.
  for (const [file, text] of [[manifestFile, keeps ? manifestText(record) : null], [theirsFile, nextTheirs && theirsText(nextTheirs)]]) {
    if (text) { const s = stageText(file, text); if (s) put(s); } else fs.rmSync(file, { force: true });
  }
  // After the record: started again, a restore still finds `original` under its name.
  if (to?.clean || own) move('original', `original-${id}`);
  if (own) move(own, 'original');
  if (!uninstall) mark();
  stopped = '';
  pruneBackups(id);

  if (missing.length) {
    console.log('not removed:');
    missing.forEach(l => console.log(l));
    console.log('Everything else is removed. Run ./install.sh --uninstall again to try these once more.');
  }
  console.log('done: restart running Claude Code sessions');
  console.log(uninstall ? `backups: your files as they were are in ${backups}. You can delete that folder. Until then, ./install.sh --restore brings the files and settings of this setup back`
    : `backup: the state before this restore is in ${backup}. ./install.sh --restore goes back to it`);
  return missing.length || byHand ? 1 : 0;
}

async function main() {
  let lang, onlyDoctor = false, skipPlugins = false, dryRun = false, replace = false, uninstall = false, here = false, restore;
  const take = [];
  while (options.length) {
    const option = options.shift();
    if (option === '--help') { console.log(usage); return 0; }
    if (option === '--doctor') onlyDoctor = true;
    else if (option === '--dry-run') dryRun = true;
    else if (option === '--replace') replace = true;
    else if (option === '--skip-plugins') skipPlugins = true;
    else if (option === '--here') here = true;
    else if (option === '--uninstall') uninstall = true;
    else if (option === '--restore') restore = options[0] && !options[0].startsWith('-') ? options.shift() : '';
    else if (option.startsWith('--restore=')) restore = option.slice('--restore='.length);
    else if (option === '--lang' || option.startsWith('--lang=')) {
      lang = option === '--lang' ? options.shift() : option.slice('--lang='.length);
      if (!lang) { console.error('--lang needs a value: en or fr'); return 1; }
    } else if (option === '--take' || option.startsWith('--take=')) {
      const names = ((option === '--take' ? options.shift() : option.slice('--take='.length))?.split(',') ?? ['']).map(name => fileName(name) ?? name);
      const keys = settingKeys(), files = fileNames(), unknown = names.filter(name => !files.includes(name) && !keys.some(key => covers(name, key)));
      if (unknown.length) {
        console.error(`--take does not know "${unknown.join(', ')}". It takes all, or some of: ${keys.join(', ')}. A name such as env takes all that starts with it. It also takes these files, which all leaves alone: ${files.join(', ')}`);
        return 1;
      }
      take.push(...names);
    } else { console.error(`Unknown option: ${option}`); return 1; }
  }
  const notHere = here && [account !== undefined && '--account', uninstall && '--uninstall', restore !== undefined && '--restore', onlyDoctor && '--doctor'].find(Boolean);
  if (notHere) { console.error(`${notHere} and --here cannot be used together`); return 1; }
  if (account !== undefined) {
    if (!NAME.test(account)) { console.error('--account needs a name made of a-z, 0-9, - and _, which starts with a letter or a digit. For example: --account work'); return 1; }
    checkAccountDir(claudeDir);
  }
  if (onlyDoctor) { console.log(JSON.stringify({ ...doctor(claudeDir, claude), ...whatIsHere() }, null, 2)); return 0; }
  // The record can be written before the other checks, and Claude Code writes in plugins/ when it adds or removes some.
  const inPlugins = skipPlugins || restore !== undefined ? [] : ['installed_plugins.json', 'known_marketplaces.json', 'cache', 'marketplaces'].map(f => `plugins/${f}`);
  for (const file of [...['settings.json', ...inPlugins].map(f => `${claudeDir}/${f}`), manifestFile, theirsFile, `${original}/settings.json`]) refuseShared(file);
  for (const dir of [ID, OLD_ID].map(name => `${claudeDir}/${name}`)) {
    // A link to a folder is fine.
    if (fs.lstatSync(dir, { throwIfNoEntry: false }) && !fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) throw new Action(`${dir} is not a folder, nor a link to one, and the record and backups of this setup go there: repair it or move it away, then run the same command again`);
  }
  if (account && envDir && path.resolve(envDir) !== path.resolve(claudeDir)) console.log(`note: CLAUDE_CONFIG_DIR is set, but --account wins: this is about ${claudeDir}`);
  const chosen = [uninstall && '--uninstall', restore !== undefined && '--restore'].filter(Boolean);
  const others = [take.length && '--take', replace && '--replace', lang && '--lang'].filter(Boolean);
  if (chosen.length && chosen.length + others.length > 1) { console.error(`${[...chosen, ...others].slice(0, 2).join(' and ')} cannot be used together`); return 1; }
  if (chosen.length) {
    task = chosen[0].slice(2);
    command = `./install.sh ${chosen[0]}${restore ? ` ${restore}` : ''}`;
    return goBack({ restore, dryRun, skipPlugins });
  }
  // The commands in settings.json hold this path. An install that is already there can still be removed.
  if (breaksQuotes(path.resolve(claudeDir))) throw new Action(`${claudeDir} has a $, a \` or a " in its path, which the shell that runs the status line and the hooks would not read as it is: rename that folder, or set CLAUDE_CONFIG_DIR to another one, ${again}`);
  const wanted = { lang, take, replace, skipPlugins, dryRun };
  if (here) command = './install.sh --here';
  // A config left alone, by Separate for example, stays so unless the person asks: what they update is the other account.
  const elsewhere = account !== undefined || here || take.length || replace || startedHere() ? [] : accountsWithSetup();
  if (elsewhere.length && !terminal) {
    const one = elsewhere.length === 1, same = given.map(o => ` ${o}`).join('');
    throw new Action(`this setup is not in ${claudeDir}, but in ${one ? 'another account' : 'other accounts'}, so nothing was written. To update ${one ? 'that one' : 'them'}, run ${elsewhere.map(a => a.update + same).join(', then ')}. To install in ${claudeDir} too, run ./install.sh --here${same}`);
  }
  if (terminal) {
    let code;
    try {
      if (elsewhere.length && await askUpdate(short(claudeDir), elsewhere.map(a => short(a.dir)))) return await updateAll(elsewhere);
      if (!dryRun) code = await questions(wanted);
    } finally { stopAsking(); }
    if (code !== undefined) return code;
  }
  return install(wanted);
}

// The record of this Claude dir. updating: files of this setup are there.
function readState(dryRun) {
  const past = history(), manifest = manifestNow(past, dryRun);
  // The first install saves the state before this setup, which stays until an uninstall. That one can leave plugins in the manifest.
  const first = !past.original && !manifest.broken && !manifest.files.size && !manifest.settings.size;
  return { past, manifest, first, ...readRecord(first, manifest), updating: isInstalled(claudeDir, manifest.files) };
}

const isHere = manifest => isInstalled(claudeDir, manifest.files) || manifest.files.size + manifest.settings.size > 0 || !!manifest.broken;
// Also after a first install that stopped: its backup is there before its manifest. Does not read settings.json, which only an
// install here needs.
function startedHere() {
  const past = history();
  return past.original || isHere(manifestNow(past, true));
}
const short = dir => (dir.startsWith(`${home}/`) ? `~${dir.slice(home.length)}` : dir);

// What an install finds here, for --doctor and for the questions: names and counts, never a value.
function whatIsHere() {
  const { manifest, first, theirs } = readState(true);
  const { differ } = planFiles({ claudeDir, lang: 'en', before: manifest.files, made: theirs.folders });
  // As if the files were all taken: the status line of this setup is one of them.
  const settings = plan(claudeDir, { ourScript: () => true, take: [], before: manifest.settings, first, wrote: theirs.wrote, theirs: theirs.settings, reading: true });
  const yours = { ...countTheirs(claudeDir, ownFiles(claudeDir, manifest.files), differ), ...Object.fromEntries(Object.entries(settings.theirs).filter(([, n]) => n)) };
  return {
    state: isHere(manifest) ? 'installed' : Object.keys(yours).length || differ.size || settings.differ.length || !settings.empty ? 'own_config' : 'new',
    files_differ: [...differ.keys()],
    settings_differ: settings.differ,
    yours,
    other_accounts: otherDirs().map(dir => ({ claude_dir: dir, installed: hasSetup(dir) })),
  };
}

// The difference between a file of the person, or those of a folder, and the ones of this setup.
function showDifference(name) {
  const { manifest, theirs } = readState(true);
  for (const f of planFiles({ claudeDir, lang: 'en', before: manifest.files, made: theirs.folders }).differ.get(name)) {
    const files = [fs.realpathSync(`${claudeDir}/${f}`), shippedFile(f)];
    const { stdout } = spawnSync('git', ['diff', '--no-index', '--no-ext-diff', '--no-textconv', '--no-color', '--ignore-cr-at-eol', '--', ...files], { encoding: 'utf8' });
    const at = stdout?.indexOf('\n@@') ?? -1;
    process.stderr.write(`\n--- ${f}, yours\n+++ ${f}, the setup's\n${at < 0 ? `Compare ${files.join('\nwith ')}\n` : stripVTControlCharacters(stdout.slice(at + 1))}\n`);
  }
}

// Asks what the options do not say, on a first install only, and adds the answers to `wanted`. Gives an exit code when there is
// nothing left to do.
async function questions(wanted) {
  // What stops an install stops it before the first question.
  const { asksLang, actions, settings, wanted: { todo, waiting }, signedIn, newCommands, revive, revivesGrok } = prepare({ ...wanted, dryRun: true });
  const here = whatIsHere(), folder = short(claudeDir), sources = pluginSources(todo), all = todo.length === allPlugins.length;
  const later = waiting.length ? `${waiting.length} more once Claude Code is updated` : '', none = wanted.skipPlugins ? 'left alone, as --skip-plugins says' : later || 'none to install';
  // cost: of all of them, in time or in space, measured in a container.
  const toInstall = (what, cost = 'about a minute') => (todo.length ? [`${todo.length} ${what}${all ? `, ${cost}` : ''}, from ${sources.map(s => s.from.split('/')[0]).join(', ')}`, later].filter(Boolean).join(', ') : none);
  if (here.state === 'installed') return;
  const asksWhat = !wanted.take.length && !wanted.replace, isNew = here.state === 'new';
  if (asksWhat && !isNew) {
    let choice;
    while ((choice = await askMenu(folder, here, account === undefined, todo.length ? toInstall('to add') : '')) === 'details') {
      showDetails(here, { actions, settings, plugins: toInstall('to install'), sources,
        others: [newCommands.length && `the command claude-${account}`, fs.existsSync(revive) && !revivesGrok && "the hooks of herdr's revive mod"].filter(Boolean) });
    }
    if (choice === 'separate') return separate();
    if (choice === 'replace') wanted.replace = true;
    if (choice === 'choose') wanted.take = await choose(here, showDifference);
  }
  if (asksWhat && isNew) {
    if (account) showAccount(folder, { command: `claude-${account}`, signedIn, plugins: toInstall('installed again for this account', 'about 0.5 GB') });
    else showNew(folder, { files: actions.map(a => a.f), settings: settings.added, rules: settings.rules, plugins: toInstall('to install') });
  }
  if (asksLang) wanted.lang = await askLanguage();
  if (asksWhat && isNew) await confirm(account ? 'Create it?' : 'Install?', sources);
}

// Asks for the name of a second account, then starts again for it: that run asks the rest.
async function separate() {
  const name = await askName(name => {
    if (!NAME.test(name)) return 'Use a-z, 0-9, - and _, with a letter or a digit first.';
    const dir = `${home}/.claude-${name}`;
    if (realPath(dir) === realPath(claudeDir)) return `${dir} is the config to leave alone: choose another name.`;
    try { checkAccountDir(dir); } catch (e) { if (e instanceof Action) return e.message; throw e; }
    if (hasSetup(dir)) return `The account ${name} already has this setup: choose another name, or update it with ./install.sh --account ${name}`;
    const { taken } = accountCommands(name);
    if (taken) return `${taken} is not from this setup, which needs that name for its command: choose another name.`;
  });
  return startFor({ name, update: `./install.sh --account ${name}` });
}

// Starts again with the same options, for one of accountsWithSetup(). Gives the exit code.
function startFor({ name, dir, update }) {
  stopAsking();
  const [script, , ...programs] = process.argv.slice(1, 7), env = { ...process.env, VOLCHAN_CODE_STARTED: update };
  if (!name && dir === `${home}/.claude`) delete env.CLAUDE_CONFIG_DIR;
  else if (!name) env.CLAUDE_CONFIG_DIR = dir;
  const args = [script, name ? firstDir : dir, ...programs, ...given.filter(o => o !== '--here'), ...(name ? ['--account', name] : [])];
  const { status, signal, error } = spawnSync(process.execPath, args, { stdio: 'inherit', env });
  if (error) throw error;
  return status ?? { SIGINT: 130, SIGTERM: 143, SIGHUP: 129 }[signal] ?? 1;
}
// A plugin that failed does not stop the others. What the person must do does: it stays the last line.
async function updateAll(accounts) {
  let code = 0;
  for (const one of accounts) {
    console.log(`\nUpdating ${short(one.dir)}`);
    code = startFor(one) || code;
    if (code > 1) break;
    // A signal waits while an account is updated: it is handled here, before the next one.
    await breathe(); await breathe();
  }
  return code;
}

// What an install would do. All that could stop it midway is checked here, before the first write.
function prepare({ lang, take, replace, skipPlugins, dryRun }) {
  if (!has('git')) throw new Action(`install git, ${again}`);
  if (!claude) throw new Action(`install Claude Code${inside} (https://code.claude.com), ${again}`);

  const { taken, files: commands } = account ? accountCommands(account) : { files: [] };
  if (taken) throw new Action(`${taken} is not from this setup, which needs that name for its command: choose another name for the account, or move it away and run the same command again`);
  const newCommands = commands.filter(c => c.verb), signedIn = fs.existsSync(`${claudeDir}/.claude.json`);
  for (const { file } of newCommands) mustBeWritable(file);

  // Status line language: --lang, else keep the previous choice, else English.
  const langFile = `${claudeDir}/statusline/lang`;
  mustBeWritable(langFile);
  const asksLang = !lang && !fs.existsSync(langFile);
  if (!lang && !asksLang) lang = fs.readFileSync(langFile, 'utf8').replace(/\s/g, '');
  lang ||= 'en';
  if (!['en', 'fr'].includes(lang)) throw Object.assign(new Error('--lang must be en or fr'), { code: 'LANG' });

  const revive = `${herdr}/mods/revive/revive.mjs`;
  // For Grok, that one writes in ~/.claude, whatever the account.
  const revivesGrok = account && fs.existsSync(revive) && (has('grok') || fs.existsSync(`${home}/.local/bin/grok`));

  mustBeWritable(manifestFile);
  mustBeWritable(theirsFile);
  const { past, manifest, first, theirs, updating } = readState(dryRun), id = newId(past);
  const backup = first ? original : `${backups}/${id}`;
  mustBeWritable(`${backup}/settings.json`);
  const { actions, lines, files, folders } = planFiles({ claudeDir, lang, replace, take, before: manifest.files, made: theirs.folders });
  const ownScript = f => files.has(f);
  if (replace) take = [...take, 'all'];
  const settings = plan(claudeDir, { ourScript: ownScript, take, before: manifest.settings, first, wrote: theirs.wrote, theirs: theirs.settings });
  const was = claudePlugins(claudeDir);
  const wanted = skipPlugins ? { record: was.exists ? manifest.plugins : new Map(), pins: manifest.pins, todo: [], sources: {}, moves: [], updates: [], waiting: [], said: [] }
    : planPlugins(was, manifest, first ? updating : startedOver(past), takesPins);
  const record = { files, settings: settings.record, plugins: wanted.record, marketplaces: manifest.marketplaces.filter(was.knows), pins: wanted.pins };
  for (const { f } of actions) mustBeWritable(`${claudeDir}/${f}`);
  return { commands, newCommands, signedIn, asksLang, revive, revivesGrok, manifest, first, theirs, updating, id, backup, actions, lines, folders, ownScript, take, settings, was, wanted, record };
}

async function install(options) {
  const { skipPlugins, dryRun } = options;
  if (dryRun) console.log('dry run: nothing is written. This is what the install would do and say.');
  // What could stop the install is checked before the first write, which this is.
  else prepare({ ...options, dryRun: true });
  const folder = moveState(dryRun);
  const ready = prepare(options);
  const { commands, newCommands, signedIn, revive, revivesGrok, manifest, first, theirs, updating, id, backup, actions, lines, folders, ownScript, take, was, wanted, record } = ready;
  let { settings } = ready;
  const say = sayer();
  const saved = actions.filter(a => fs.existsSync(`${claudeDir}/${a.f}`));
  const changing = first || actions.length > 0 || settings.changed || !!manifest.broken;
  const announceBackup = () => say(`backup: the files this install replaces are in ${dryRun ? `${folder}/backups${first ? '/original' : ''}` : backup}`);
  for (const { verb, f } of actions) if (dryRun || verb === 'remove') say(`${verb}: ${f}`);
  for (const { verb, file } of newCommands) say(`${verb}: ${file}`);
  for (const { state, file } of commands) if (state === 'changed') say(`kept: ${file}, which you changed. To take the one of this setup, delete it, then run ./install.sh again`);
  say(manifest.broken);
  lines.forEach(say);
  const oldRtk = [settings.dropsRtk && 'hook', actions.some(a => a.verb === 'remove' && /\brtk\.md$/i.test(a.f)) && 'guide'].filter(Boolean);
  if (oldRtk.length) say(`note: this setup no longer adds rtk, so the ${oldRtk.join(' and ')} it had added ${oldRtk.length > 1 ? 'are' : 'is'} removed. An rtk you set up yourself stays`);
  wanted.said.forEach(say);
  const hadSettings = settings.exists, savesSettings = settings.changed && hadSettings;
  if (dryRun) {
    if (saved.length || savesSettings) announceBackup();
    say(`settings: ${settings.keys.join(', ') || 'no change'}`);
    settings.said.forEach(say);
    if (!skipPlugins) {
      say(`marketplaces: ${Object.keys(wanted.sources).join(', ') || 'none to add'}`);
      say(`plugins: ${wanted.todo.join(', ') || 'none to add'}`);
      if (wanted.updates.length) say(`plugins to bring to the commits this setup reviewed: ${wanted.updates.join(', ')}`);
      if (wanted.waiting.length) say(`plugins that need Claude Code ${PINS_SINCE.join('.')} or newer: ${wanted.waiting.join(', ')}`);
    }
    if (fs.existsSync(revive) && !revivesGrok) say("herdr: the install of its revive mod's hooks");
    if (updating) otherAccounts().forEach(l => print(l));
    return 0;
  }

  stopped = 'your files are unchanged, so no backup is kept';
  fs.mkdirSync(claudeDir, { recursive: true });
  removeMoved();
  removeOldTemps(commands);
  const saveState = folder => makeBackup(folder, { files: [...ownFiles(claudeDir, manifest.files), ...saved.map(a => a.f)], settings, theirs, made: first ? id : undefined });
  if (changing) {
    if (saved.length || savesSettings) announceBackup();
    unfinishedBackup = `${backups}/unfinished`;
    fs.rmSync(unfinishedBackup, { recursive: true, force: true });
    await saveState(unfinishedBackup);
    // A file of theirs replaced later on: the dated backups are removed in time, the original one is not. It holds their last
    // version, unless what looks like theirs is an old file of this setup, without its manifest.
    for (const { f, theirs: isTheirs } of saved) {
      if (!isTheirs || first || (fs.existsSync(`${original}/${f}`) && !manifest.files.size)) continue;
      stage(`${original}/${f}`, fs.readFileSync(`${claudeDir}/${f}`), fs.statSync(`${claudeDir}/${f}`).mode & 0o777, true);
    }
  }
  for (const { f, next, mode } of actions) {
    await breathe();
    if (next) stage(target(`${claudeDir}/${f}`), next, mode);
  }
  for (const { file, next } of newCommands) stage(file, next, 0o755);
  const theirsNow = () => theirsText({ settings: theirs.settings, hooks: settings.hooks, folders,
    wrote: Object.fromEntries([...settings.record].filter(([, r]) => r?.wrote !== undefined).map(([key, r]) => [key, r.wrote]).sort()) });
  const save = (file, text) => { const s = stageText(file, text); if (s) put(s); };
  const saveManifest = () => save(manifestFile, manifestText(record));
  const ahead = stageText(theirsFile, theirsNow());
  stageText(manifestFile, manifestText(record));
  await breathe();
  if (changing) fs.renameSync(unfinishedBackup, backup);
  unfinishedBackup = '';
  stopped = 'some files may be installed: run ./install.sh again to finish';
  mark();
  // Before settings.json, so that a run that stops here still knows what was there.
  if (ahead) put(ahead);
  settings.write();
  settings.said.forEach(say);
  const removed = actions.filter(a => a.verb === 'remove').map(a => a.f);
  // The instructions move in one step: an error leaves them in CLAUDE.md, never in both places or in none.
  const moved = removed.some(f => /^(CLAUDE\.md$|rules\/)/.test(f)) ? staged.filter(s => s.isNew && s.dest.startsWith(`${claudeDir}/rules/`)) : [];
  try {
    moved.forEach(put);
    if (removed.includes('CLAUDE.md')) fs.rmSync(`${claudeDir}/CLAUDE.md`);
  } catch (e) {
    for (const { dest } of moved) fs.rmSync(dest, { force: true });
    throw e;
  }
  for (const f of removed) fs.rmSync(`${claudeDir}/${f}`, { force: true });
  // The manifest is the last one.
  for (const s of staged) if (s !== ahead && !moved.includes(s)) put(s);
  stopped = 'but your files and settings are in place, only plugins are missing: run ./install.sh again to finish';

  // Recorded one by one, so that Ctrl-C loses none. What was there before is not this setup's to remove one day.
  const missing = await installPlugins(wanted, name => {
    const now = claudePlugins(claudeDir), { declared, onDisk } = now.source(name);
    if (pinOf(name) && (onDisk ?? declared)?.ref === pinOf(name)) record.pins[name] = pinOf(name);
    if (was.enabled(name) === undefined && now.enabled(name)) {
      record.plugins.set(name, !was.installed(name) || manifest.plugins.get(name)?.added ? { added: true } : {});
    }
    if (!was.knows(name) && now.knows(name)) record.marketplaces = [...new Set([...record.marketplaces, name])];
    saveManifest();
  });
  stopped = '';
  // The plugins just installed can make some old hooks useless.
  settings = plan(claudeDir, { ourScript: ownScript, take, before: record.settings });
  if (settings.changed) {
    // Settings made by this very install are not a state to go back to.
    if (hadSettings) {
      if (!fs.existsSync(backup)) await saveState(backup);
      announceBackup();
    }
    save(theirsFile, theirsNow());
    settings.write();
    settings.said.forEach(say);
  }
  record.settings = settings.record;
  saveManifest();
  pruneBackups(path.basename(backup));

  // plannotator's plugin hooks call its CLI: the person installs it, this script runs no third-party installer.
  if (!has('plannotator') && settings.enabled('plannotator@plannotator')) {
    console.log(`note: the plannotator plugin needs its CLI. ${process.platform === 'win32'
      ? `In PowerShell, run: & ([scriptblock]::Create((irm https://plannotator.ai/install.ps1))) -Minimal -Version ${plannotatorCli}`
      : `Run: curl -fsSL https://plannotator.ai/install.sh | bash -s -- --minimal --version ${plannotatorCli}`}`);
  }
  // herdr's revive mod wires its own Claude hooks when the herdr desktop app is here.
  if (revivesGrok) console.log("note: the hooks of herdr's revive mod are not added to this account: with Grok, its installer also writes in ~/.claude");
  else if (fs.existsSync(revive)) {
    await run(process.execPath, [revive, 'install', '--no-shell']).catch(() => console.log('warn: revive hooks not installed'));
  }
  console.log('note: ./install.sh --restore undoes the last change, ./install.sh --uninstall removes this setup');
  for (const l of missing) console.log(l);
  if (missing.length) console.log('Everything else is installed. Run ./install.sh again to try these once more.');
  if (updating) otherAccounts().forEach(l => print(l));
  console.log('done: restart running Claude Code sessions');
  if (account) {
    const command = `claude-${account}`;
    if (!updating || newCommands.some(c => c.verb === 'add')) {
      console.log(`The account ${account} is ready:\n  command  ${command}\n  folder   ${claudeDir}\n  login    ${signedIn ? 'as before' : `the first ${command} asks you to sign in`}\n  update   git pull && ./install.sh`);
    }
    if (!onPath) {
      console.log(`note: ~/.local/bin is not on your PATH. To have the command, add this line to the startup file of your shell, such as ~/.zshrc or ~/.bashrc:\n  alias ${command}='"$HOME/.local/bin/${command}"'`);
      if (process.platform === 'win32') console.log(`In PowerShell, add this one to the file that $PROFILE names:\n  function ${command} { & "$HOME\\.local\\bin\\${command}.cmd" @args }`);
    }
  }
  needsNewerClaude(wanted.waiting);
  return missing.length ? 1 : 0;
}
function needsNewerClaude(waiting) {
  if (waiting.length) throw new Action(`update Claude Code, for example with claude update, then run ./install.sh again. ${version.join('.')} cannot add a marketplace at a commit, which needs ${PINS_SINCE.join('.')} or newer, so these plugins were not installed or updated: ${waiting.join(', ')}. Everything else is installed`);
}

try {
  process.exitCode = await main();
} catch (e) {
  // Ctrl-C during the search for a program looks like a missing program: let the signal be handled first.
  await breathe(); await breathe();
  cleanUp();
  if (['EACCES', 'EPERM'].includes(e.code) && e.path) try { refuseOthers(claudeDir, e.path); } catch (action) { e = action; }
  if (e instanceof Action) console.log(`ACTION: ${e.message.replace('./install.sh again', `${command} again`)}`);
  else console.error(e.code || e instanceof Cancelled ? e.message : e);
  process.exitCode = e instanceof Action ? 2 : e instanceof Cancelled ? 130 : 1;
}
