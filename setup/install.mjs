// Installs this setup in the person's Claude dir. install.sh, or install.ps1 from PowerShell, finds the programs, then starts it:
// node install.mjs <claude dir> <claude program or ""> <" inside WSL" or ""> <1 when the input is a terminal, 2 when the output is too, or "">
//   <1 when ~/.local/bin is on PATH, or ""> [options]
// Exit codes: 0 done, 1 error, 2 the person must act (last line starts with "ACTION:"), 130 cancelled at a question.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { isDeepStrictEqual, stripVTControlCharacters } from 'node:util';
import { accountCommands, BAND, countOf, countTheirs, fileName, fileNames, hash, hasState, isInstalled, manifestText, names, ourScript, ourTheme, ownFiles, planBack, planFiles, planSkills, readManifest, removeFolders, shippedFile, snapshots, stateOf, unitsOf } from './files.mjs';
import { aboutAccount, aboutChanges, ask, askChanges, askMenu, askName, askNotice, askPathLine, askProgram, askUpdate, Cancelled, changesOf, choose, goThrough, languages, lineFact, planOf, reading, stopAsking, table, unnamed } from './menu.mjs';
import { Action, breaksQuotes, claudePlugins, covers, doctor, forgetPlugin, hadRtk, has, herdr, home, ID, languageName, LANGUAGE_SIGNS, lineScript, marketplaceOf, nodeDir, OLD_ID, pinOf, plan, plannotatorFiles, planPlugins, plugins as allPlugins, pluginSources,
  pluginsToRemove, quoted, readTheirs, refuseOthers, releaseMarketplace, removeSettings, rename, restoreSettings, settingKeys, simpleValue, slash, theirSettings, theirsFromBackups, whereIs } from './merge.mjs';
import { isDownloaded, withDownload } from './download.mjs';
import { callable, command as programCommand, download, isReviewed, isSkill, PLUGIN as PLANNOTATOR, programFile, programState, release, scriptName, skillFiles, skillNames, start as startProgram, startEnv } from './plannotator.mjs';
import { follow, previewed, restored, restoreRows, stoppedAt, theEnd, title, uninstalled, uninstallRows, updated, upToDate } from './report.mjs';
import { asksUpdates, noticeLine, pathLine, putsFolder, startupFile, withLine, withNotice, withoutLine, withoutNotice } from './startup.mjs';
import { filesOf, folder as noticeFolder, missingFolders, readRecord as readNotice, recordFile as noticeFile, removeFolder, startupFiles } from './terminal.mjs';
import { liveLog, REASON, withoutSecrets } from './live.mjs';
import { closeStage, coloured, openStage, plain, showBelow, up, useTerminal } from './stage.mjs';
import { speak, spoken, stays, t } from './texts.mjs';
import { isOlder, version as ownVersion } from './version.mjs';
import { inPowerShell, launchOf, runsShellHooks, stopTree } from './windows.mjs';

const [firstDir, claude, inside, terminal, onPath, ...options] = process.argv.slice(2), given = [...options];
// Read before the other options: all the rest is about its Claude dir.
let account;
for (let at; (at = options.findIndex(o => /^--account(=|$)/.test(o))) !== -1;) {
  const [option, name] = options.splice(at, options[at] === '--account' ? 2 : 1);
  account = name ?? option.slice('--account='.length);
}
const typed = [...options];
const NAME = /^[a-z0-9][a-z0-9_-]*$/, claudeDir = account === undefined ? firstDir : `${home}/.claude-${account}`, envDir = process.env.CLAUDE_CONFIG_DIR;
const absolute = dir => path.resolve(dir).replaceAll(path.sep, '/'), dirNow = absolute(claudeDir);
// install.ps1 gives what starts it again, and how to get git when the person goes on without it.
const { VOLCHAN_CODE_POWERSHELL: starter, VOLCHAN_CODE_WITHOUT_GIT: gitCommand } = process.env, forShell = text => {
  if (typeof text !== 'string') return text;
  const own = withDownload(text);
  return starter ? inPowerShell(own, starter) : own;
};
if (starter || isDownloaded) for (const out of ['log', 'error']) { const write = console[out]; console[out] = text => write(forShell(text)); }
const print = console.log;
// For the programs started from here too.
if (account) process.env.CLAUDE_CONFIG_DIR = claudeDir;
// Git Bash does not translate a path with a ' for a Windows program, which takes /c/Users/O'Brien for C:\c\Users\O'Brien.
else if (envDir) process.env.CLAUDE_CONFIG_DIR = dirNow;
// started: the command that updates this account, in a run that startFor() began.
const started = process.env.VOLCHAN_CODE_STARTED, isOther = dirNow !== absolute(`${home}/.claude`);
const self = account ? `./install.sh --account ${account}` : started ?? (isOther ? `CLAUDE_CONFIG_DIR=${quoted(dirNow)} ./install.sh` : undefined);
// What goes before a `claude` command for it to be about this account.
const variable = account ? `CLAUDE_CONFIG_DIR=${quoted(claudeDir)} ` : self?.replace('./install.sh', '') ?? '';
// Not a command that already names its account: that of another one.
const BARE = /(?<!CLAUDE_CONFIG_DIR(?:='(?:[^']|'\\'')*')? )\.\/install\.sh(?! --account)/g;
let forAccount = forShell;
if (self) {
  // The commands it tells the person to run would otherwise change the first account.
  forAccount = text => (typeof text !== 'string' ? text : forShell(text.replace(BARE, () => self)
    .replace(/\bclaude plugin (?=[a-z])/g, () => `${variable}claude plugin `)));
  for (const out of ['log', 'error']) { const write = console[out]; console[out] = text => write(forAccount(text)); }
}
// For report.mjs, which then never folds a command: one of its lines alone could act on another account. say() writes a normal space.
const whole = command => forAccount(command).replaceAll(' ', '\u00a0');
const again = 'then run ./install.sh again';
// On a terminal, report.mjs says it, in the language of the person. The lines that it does not cover are kept for its end: they show in full.
const COVERED = new RegExp(['(add|update|remove|replace|restore|backup|backups|done|plugin|plugins|marketplaces|settings|version): ', 'plugin \\S+$', 'settings merged into', 'kept: your own .* run .*--take', 'kept: plugins/claude-hud/',
  "note: (settings of this setup added|settings updated|permission rules added|to take this setup's version|a line added to .* asks about a new version|plugins and marketplaces are not touched|.*install.sh.* --restore undoes|the plannotator plugin)", 'The account '].map(start => `^${start}`).join('|'));
// An install names them too. An uninstall and a restore only count: a file that stays there must be named.
const KEPT = /^kept: .*(yours or changed by you|which you changed)$/;
let onScreen = false, notes = [];
const { log } = console;
function useScreen() {
  onScreen = true;
  console.log = line => {
    if (COVERED.test(line) || (task === 'install' && KEPT.test(line))) return;
    const note = stays(forAccount(line));
    // What is shown before a run is said again while it works.
    if (!notes.includes(note)) notes.push(note);
  };
}
const takeNotes = () => notes.splice(0);
// Back to plain lines: for an error, or when nothing else said them.
function leaveScreen() {
  closeStage();
  showBelow();
  console.log = log;
  takeNotes().forEach(line => print(line));
}
// restoring names the backup that the next --restore goes to, when it is not the newest one: that of a restore that stopped, or,
// followed by " uninstall", the state before an uninstall, also when that one ran several times.
let state, manifestFile, theirsFile, backups, original, restoring;
function useState(dir) {
  state = dir; manifestFile = `${state}/manifest.json`; theirsFile = `${state}/theirs.json`;
  backups = `${state}/backups`; original = `${backups}/original`; restoring = `${backups}/restoring`;
}
useState(stateOf(claudeDir));
const { R_OK, W_OK, X_OK } = fs.constants;
const MINUTE = 60_000;
const usage = `Usage: ./install.sh [options]
Installs this setup, or updates it. What is yours is kept. In a terminal, the first install asks what to do, unless
--take or --replace already says it. An update, --restore and --uninstall show there what they would change, and
ask first. When only other accounts have this setup, it asks whether to update them instead. Without a terminal, it then
writes nothing and gives the commands, exit code 2.
  --dry-run        show what would change, write nothing
  --take <names>   take this setup's value for these settings, deleted ones included, after a backup:
                   model,theme or hooks.new-version or hooks or all. Also for the files you name:
                   rules/volchan-code.md or skills/create-team
  --replace        --take all, and the same for the files you also have, changed or deleted; your CLAUDE.md is kept
  --here           install in this config, even when another account has this setup and this one does not
  --lang en|fr     language of the status line
  --claude-lang <language>
                   language of the answers of Claude and its agents: en, fr or any name, such as italian. It sets
                   "language" in settings.json. The files they write stay in English
  --plain          on a terminal, ask and answer line by line, without picture or colour, for a screen reader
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
function sharedWith(file) {
  const at = file.slice(claudeDir.length), real = realPath(file), linked = real !== realPath(claudeDir) + at;
  // Of an account in the home itself, only the same file or folder: the rest of the home is not its own.
  const within = dir => `${realPath(dir)}/${realPath(dir) === realPath(home) ? `${at.split('/')[1]}/` : ''}`;
  return otherDirs(firstDir).find(dir => (linked && real.startsWith(within(dir))) || real === realPath(dir + at));
}
function refuseShared(file) {
  const other = account && file.startsWith(`${claudeDir}/`) && sharedWith(file);
  if (other) throw new Action(`${file} is shared with ${other} through a link, so both accounts would change: replace the link with a copy${file.startsWith(`${claudeDir}/plugins/`) ? ', or add --skip-plugins' : ''}, then run the same command again`);
}
// Without --account, both change, and the run says so.
const sharing = (actions, settings) => [...new Set([...actions.map(a => a.f), ...(settings?.changed ? ['settings.json'] : [])].map(f => sharedWith(`${claudeDir}/${f}`)))].filter(Boolean)
  .map(dir => `note: files changed here are shared with ${short(dir)} through a link, so that account changes too`);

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

// A new file takes the place of the old one: that one must not belong to someone else, nor have another name through a hard link.
function mustBeReplaceable(file) {
  mustBeWritable(file);
  const s = fs.statSync(file, { throwIfNoEntry: false });
  if (s && (s.nlink > 1 || (process.getuid && s.uid !== process.getuid()))) throw new Error(`${file} cannot be replaced`);
}
// The startup file of the shell of the person: { file, isThere: it puts ~/.local/bin on the PATH already }, or { file, data, and what
// withLine() gives }. Nothing when it is not known, or cannot get our line.
function startup() {
  const file = startupFile();
  try {
    if (!file) return undefined;
    if (fs.existsSync(file) && fs.statSync(file).isFile() && putsFolder(fs.readFileSync(file, 'utf8'))) return { file, isThere: true };
    mustBeReplaceable(file);
    const data = fs.existsSync(file) ? fs.readFileSync(file) : undefined, line = withLine(file, data ?? Buffer.alloc(0));
    return line && { file, data, ...line };
  } catch { return undefined; }
}
// Not when it changed since `data` was read. data: undefined for a file that was not there.
function replaceStartup(file, data, next) {
  stage(target(file), next);
  if (data ? !fs.readFileSync(file).equals(data) : fs.existsSync(file)) throw new Error(`${file} just changed`);
  put(staged[staged.length - 1]);
}
const stuckLine = file => `kept: the line in ${short(file)} that puts ~/.local/bin on your PATH, since the file cannot be changed. Remove it yourself if you do not need it`;
const stuckNotice = file => `kept: the line in ${short(file)} that asks about a new version, since the file cannot be changed. Remove it yourself if you do not need it`;
const changedLine = file => `kept: the line of this setup in ${short(file)}, which you changed`;
// What becomes of our line when this setup goes. The file of now decides, never an older copy. path: its record. goes: the names of the
// commands that go too. needed: the plannotator plugin stays. Gives { says, file: when the line goes, heir: the account that gets the
// record, stays: when this account keeps it }.
function planLine({ file, size } = {}, goes, needed) {
  if (typeof file !== 'string' || !fs.existsSync(file)) return {};
  const name = short(file);
  try {
    const { next, isChanged } = withoutLine(file, fs.readFileSync(file), size);
    if (!next) return { says: isChanged && changedLine(file) };
    const accounts = otherSetups();
    if (accounts.length) return { says: `kept: the line in ${name} that puts ~/.local/bin on your PATH, also used by ${accounts.map(short).join(', ')}`, heir: heirOf(accounts, 'path') };
    if (needed) return { says: `kept: the line in ${name} that puts ~/.local/bin on your PATH, which the plannotator plugin needs`, stays: true };
    if (hasOtherPrograms([path.basename(programFile), ...goes])) return { says: `kept: the line in ${name} that puts ~/.local/bin on your PATH, which other programs there need` };
    mustBeReplaceable(file);
    return { says: `remove: the line in ${name} that puts ~/.local/bin on your PATH`, file };
  } catch { return { says: stuckLine(file) }; }
}
function removeLine({ file, size, made }, without = withoutLine) {
  const data = fs.readFileSync(file), { next } = without(file, data, size);
  if (!next) return;
  if (made && !next.length && !isLink(file)) fs.rmSync(file);
  else replaceStartup(file, data, next);
}

// The question about a new version when a terminal opens: { record: what this machine has of it, files: the startup files, each with isThere, or
// with its data and what withNotice() gives, asks: the person has not answered yet }. Nothing where no terminal could ask. wants: a yes of this run. Once there is an answer the files do not
// matter any more, and PowerShell takes a second to name them.
function noticeNow(wants) {
  try {
    const record = readNotice(), files = (record.wants === undefined || wants ? startupFiles(!!starter) : []).flatMap(({ file, program }) => {
      try {
        const data = fs.existsSync(file) ? fs.readFileSync(file) : undefined;
        if (data && asksUpdates(data)) return [{ file, isThere: true }];
        mustBeReplaceable(file);
        const line = withNotice(file, data ?? Buffer.alloc(0), program);
        return line ? [{ file, data, ...line }] : [];
      } catch { return []; }
    });
    if (!files.length && !record.isThere) return undefined;
    mustBeWritable(noticeFile);
    return { record, files, asks: record.wants === undefined && files.length > 0 && !files.some(f => f.isThere) };
  } catch { return undefined; }
}
// The folder that the accounts share. Only for this person, whatever the umask: a terminal runs what is in it.
function writeShared(record, isNew) {
  newFolders.push(...missingFolders([noticeFile]));
  fs.mkdirSync(noticeFolder, { recursive: true, mode: 0o700 });
  try { fs.chmodSync(noticeFolder, 0o700); } catch {}
  for (const [file, text] of filesOf(record, isNew)) { stage(target(file), text, 0o600, true); put(staged[staged.length - 1]); }
}
// Writes that folder, then the line in the files that the question named. answer: { wants, files }, when it was asked.
// path: the record of the other line, which can have made the same file. save(): makes the backup, and gives its folder. Gives the files that got
// the line.
async function setNotice({ record, files }, { wants, files: named = [] } = {}, { isNew, path, save, say }) {
  const isThis = dir => realPath(dir) === realPath(dirNow), accounts = record.accounts.filter(dir => isThis(dir) || hasSetup(dir));
  if (!accounts.some(isThis)) accounts.push(dirNow);
  const adds = files.filter(f => wants && f.next && named.includes(f.file)), there = files.filter(f => f.isThere && !record.lines.some(l => l.file === f.file));
  const next = { accounts, wants: wants ?? record.wants ?? (files.some(f => f.isThere) || undefined), folders: [...new Set([...record.folders, ...missingFolders([noticeFile, ...adds.map(f => f.file)])])],
    lines: [...record.lines.filter(l => !adds.some(f => f.file === l.file)), ...there.map(({ file }) => ({ file })),
      // The other line goes first at the end: this one then knows how the file was before both.
      ...adds.map(({ file, data, size }) => ({ file, size: size ?? (path?.file === file ? path.size : undefined), made: !data || (path?.file === file && path.made) || undefined }))] };
  writeShared(next, isNew || !isDeepStrictEqual(accounts, record.accounts));
  const added = [];
  for (const { file, data, next: text } of adds) {
    try {
      if (data) await saveStartup(file, save, say);
      replaceStartup(file, data, text);
      added.push(file);
    } catch { next.lines = next.lines.filter(l => l.file !== file); writeShared(next); }
  }
  return added;
}
async function saveStartup(file, save, say) {
  const folder = await save(), copied = savedStartup(folder, file);
  // Of two lines in one run, the first one saw the file as it was.
  if (!fs.existsSync(copied)) copy(file, copied);
  say(`backup: ${short(file)} as it was is in ${copied}`);
}
// What becomes of it when this setup goes: { says, record, others: the accounts that keep it, lines: those to remove }.
function planNotice() {
  const record = readNotice(), others = record.accounts.filter(dir => realPath(dir) !== realPath(dirNow) && hasSetup(dir)), says = [], lines = [];
  const all = new Map([...startupFiles(!!starter).map(({ file }) => ({ file })), ...record.lines].map(l => [l.file, l]));
  for (const l of all.values()) {
    if (!fs.existsSync(l.file)) continue;
    try {
      const { next, isChanged } = withoutNotice(l.file, fs.readFileSync(l.file), l.size);
      if (!next) { if (isChanged) says.push(changedLine(l.file)); continue; }
      if (others.length) { says.push(`kept: the line in ${short(l.file)} that asks about a new version, also used by ${others.map(short).join(', ')}`); continue; }
      mustBeReplaceable(l.file);
      says.push(`remove: the line in ${short(l.file)} that asks about a new version`);
      lines.push(l);
    } catch { if (record.lines.includes(l)) says.push(stuckNotice(l.file)); }
  }
  return { says, record, others, lines };
}
function removeNotice({ record, others, lines }, say) {
  if (others.length) return writeShared({ ...record, accounts: others }, others.length !== record.accounts.length);
  for (const l of lines) try { removeLine(l, withoutNotice); } catch { say(stuckNotice(l.file)); }
  removeFolder(record);
}

// The record of the first of these accounts that can take over plannotator[key].
const heirOf = (accounts, key) => accounts.map(dir => `${stateOf(dir)}/manifest.json`).find(file => {
  try { const { broken, plannotator } = readManifest(file); mustBeWritable(file); return fs.existsSync(file) && !broken && !plannotator[key]; } catch { return false; }
});
function hasOtherPrograms(ours) {
  const dir = path.dirname(programFile), runs = f => can(f, X_OK) && fs.statSync(f).isFile();
  try { return fs.readdirSync(dir).some(f => !ours.includes(f) && runs(`${dir}/${f}`)); } catch { return fs.existsSync(dir); }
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
let stopped = '', unfinishedBackup = '', ownTemp = '', task = 'install', command = './install.sh';
const UNCHANGED = 'your files are unchanged, so no backup is kept';
// For a run that a signal stops. asks: while there are questions. progress: from follow(), once the files are there. isNew: an install
// that asked. isAgreed: an update that the person said yes to. isAdding: the program of plannotator is on its way.
let asks = false, progress, isNew = false, isAgreed = false, isAdding = false;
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
const put = ({ tmp, dest }) => rename(tmp, dest);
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
// Puts back what is taken out of Claude Code's files only while one of its commands runs.
let undo = () => {};
// Records what `claude` did for the plugin or the marketplace on its way: it can have finished its work, whatever its exit code.
let recordNow = () => {};
function cleanUp() {
  try { undo(); } catch {}
  try { recordNow(); } catch {}
  for (const { tmp } of staged) try { fs.rmSync(tmp, { force: true }); } catch {}
  for (const dir of [unfinishedBackup, ownTemp].filter(Boolean)) try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); } catch {}
  // Those that got no file.
  for (const d of newFolders.sort((a, b) => b.length - a.length)) try { fs.rmdirSync(d); } catch {}
}
// On every way out. First the program, which writes in the same files: a signal waits for its end, this long at most.
const LAST_WRITES = 2000;
let leaveNow;
process.on('exit', () => { stopChild(); cleanUp(); });
const sayStopped = () => { if (stopped) console.error(`error: the ${task} stopped before the end, ${stopped}`); };
for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) {
  process.on(signal, () => {
    // The second one does not wait. A terminal that closes sends several SIGHUP.
    if (leaveNow) { if (signal !== 'SIGHUP') leaveNow(); return; }
    leaveNow = () => { stopChild('SIGKILL'); process.exit(code); };
    closeStage();
    showBelow();
    if (!asks && !onScreen) sayStopped();
    // Before the first change, nothing is written, whatever this run was about to do.
    else stoppedAt({ run: whole, ...((progress || (stopped && stopped !== UNCHANGED)) && { command, progress: isNew && progress, program: isAdding && programCommand }) });
    if (!child?.pid) process.exit(code);
    // Before run() hears of it, which would start the next program.
    child.on('close', () => process.exit(code));
    stopChild();
    setTimeout(leaveNow, LAST_WRITES);
  });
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
const otherSetups = () => [...new Map(otherDirs(firstDir).filter(hasSetup).map(dir => [realPath(dir), dir])).values()];
// Those of them that have the plannotator plugin: its program serves them all.
const programUsers = () => otherSetups().filter(dir => { try { return claudePlugins(dir).installed(PLANNOTATOR); } catch { return false; } });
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
// The note that names them, but not in a run that startFor() began: it is one of several. Their commands are not for this account.
function sayOthers() {
  const lines = started ? [] : accountsWithSetup().map(({ dir, update }) => `\n  ${dir}: ${update}`);
  if (!lines.length) return;
  const note = `note: this setup is also in other accounts, which this run does not change. To update them:${lines.join('')}`;
  if (onScreen) notes.push(stays(forShell(note))); else print(note);
}

// Gives the folder of the record and the backups its new name, in one step: a stop leaves it whole, under one name or the other. Of a
// link, only the link gets it. Returns the folder in use from then on.
function moveState(dryRun) {
  const now = `${claudeDir}/${ID}`, old = `${claudeDir}/${OLD_ID}`;
  if (state === old) {
    // Renamed, the files this run still has to read would be gone, or the person would not find their clone any more.
    if (realPath(slash(process.argv[1])).startsWith(`${realPath(old)}/`) || fs.existsSync(`${old}/setup/install.mjs`)) {
      console.log(`note: ${old} keeps its name, because a copy of this setup is in it`);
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
    try { if (!dryRun) rename(old, now); } catch (e) {
      console.log(`note: ${old} could not be renamed to ${ID} (${e.code}). It is used as it is, and the next run tries again`);
      return old;
    }
    console.log(`move: ${OLD_ID}/ to ${ID}/, with your backups`);
    if (!dryRun) useState(now);
  } else if (hasState(old) && realPath(old) !== realPath(now)) console.log(`note: ${old} is not used, ${now} is. An older copy of this setup may have made it: delete it if you need none of its backups`);
  return now;
}

// Where this run draws, a program gets no terminal: it cannot ask, nor print there, and Ctrl-C does not reach it.
let child, apart;
const live = liveLog();
// alone: never a terminal, whatever draws, nor the console of this window on Windows. limit: in ms. shown: the command in the log.
const run = (program, args, { alone, limit, env, verbatim, shown = [path.basename(program), ...args] } = {}) => new Promise((resolve, reject) => {
  apart = (alone || !plain) && process.platform !== 'win32';
  child = spawn(program, args, { cwd: nodeDir, stdio: ['ignore', 'pipe', 'pipe'], detached: apart, windowsHide: !!alone, windowsVerbatimArguments: verbatim, env: { ...process.env, ...(coloured && { FORCE_COLOR: '1' }), ...env } });
  live.begin(shown.map(a => (/\s/.test(a) ? quoted(a) : a)).join(' '));
  const said = { stdout: '', stderr: '' }, timer = limit && setTimeout(() => { said.stderr = `it took more than ${limit / MINUTE} minutes`; stopChild(); }, limit);
  for (const name of ['stdout', 'stderr']) child[name].setEncoding('utf8').on('data', data => { live.print(name, data); if (said[name].length < 1e6) said[name] += data; });
  child.on('error', e => { clearTimeout(timer); child = undefined; live.end(true); reject(e); }).on('close', (code, signal) => { clearTimeout(timer); child = undefined; live.end(code !== 0); if (code === 0) resolve(); else reject(Object.assign(new Error(`exit code ${code}`), { code, signal, ...said })); });
});
function stopChild(signal = 'SIGTERM') {
  if (!child?.pid) return;
  try {
    if (process.platform === 'win32') stopTree(child);
    // What a shell starts with & ignores SIGINT.
    else process.kill(apart ? -child.pid : child.pid, signal);
  } catch {}
}

const CLAUDE = path.isAbsolute(claude) ? claude : path.resolve(claude);
// A marketplace at a commit comes with its whole history: more than the two minutes Claude Code gives it on a slow network.
process.env.CLAUDE_CODE_PLUGIN_GIT_TIMEOUT_MS ??= '300000';
// Claude Code adds a marketplace at a commit since this version.
const PINS_SINCE = [2, 1, 324];
let version;
// A version that cannot be read counts as new enough: the add then says what is wrong.
function takesPins() {
  if (!version) {
    const { program, args, env, verbatim } = launchOf(CLAUDE, ['--version']);
    version = /(\d+)\.(\d+)\.(\d+)/.exec(spawnSync(program, args, { cwd: nodeDir, encoding: 'utf8', input: '', windowsVerbatimArguments: verbatim, env: { ...process.env, ...env } }).stdout)?.slice(1).map(Number) ?? [];
  }
  const at = version.findIndex((n, i) => n !== PINS_SINCE[i]);
  return at < 0 || version[at] > PINS_SINCE[at];
}

// Runs a program and gives why it failed, or nothing.
async function tryRun(...command) {
  try {
    await run(...command);
  } catch (e) {
    const cutUp = (text = '') => stripVTControlCharacters(text).split(/[\r\n]+/).map((line, i, all) => ({ line, isOpen: i === all.length - 1 }));
    const lines = [...cutUp(e.stderr), ...cutUp(e.stdout)].filter(({ line }) => line.trim());
    const { line, isOpen } = lines.find(l => REASON.test(l.line)) ?? lines[0] ?? { line: '' }, text = line.replace(/^.*✘/, ''), safe = withoutSecrets(text, isOpen);
    const reason = safe.replace(/[\x00-\x1f\x7f-\x9f]/g, '').trim().slice(0, 500);
    // Cut, it can say too little.
    return reason && safe === withoutSecrets(text) ? reason : `${reason || 'no reason given'} (${e.signal ? `signal ${e.signal}` : `exit code ${e.code}`})`;
  }
}

// The same for a program that can be a script.
async function tryStart(file, args, options) {
  let start;
  try { start = launchOf(file, args); } catch (e) { return e.message; }
  return tryRun(start.program, start.args, { ...options, ...start });
}
const claudePlugin = (...args) => tryStart(CLAUDE, ['plugin', ...args], { shown: ['claude', 'plugin', ...args] });

// Runs it, then restore, which puts back what was taken out for it.
async function claudePluginThen(restore, ...args) {
  undo = restore;
  const reason = await claudePlugin(...args);
  restore();
  undo = () => {};
  return reason;
}

// moves: it is there, at another commit.
async function addMarketplace(name, source, moves) {
  if (moves) return claudePluginThen(releaseMarketplace(claudeDir, name), 'marketplace', 'add', source);
  const reason = await claudePlugin('marketplace', 'add', source);
  if (!reason || pinOf(name)) return reason;
  // Older Claude Code versions refuse to add a marketplace they already have.
  const update = await claudePlugin('marketplace', 'update', name);
  return update && (/already/i.test(reason) ? update : reason);
}

// Installs a plugin, or brings the one that is there to the commit of its marketplace: it stays until then, also after a failure.
async function installPlugin(name, isNew) {
  const reason = isNew && await claudePlugin('install', name, '--scope', 'user');
  if (reason) return reason;
  const from = marketplaceOf(name), commit = pinOf(from);
  const isDone = () => {
    const now = claudePlugins(claudeDir);
    return !commit || !now.installed(name) || now.commit(name) === commit || now.source(from).onDisk?.ref !== commit;
  };
  if (isDone()) return;
  const refused = await claudePlugin('update', name, '--scope', 'user');
  if (isDone()) return;
  // Before 2.1.358, an update leaves alone a plugin whose version has the same name in both commits.
  const restore = forgetPlugin(claudeDir, name), failed = restore && await claudePluginThen(restore, 'install', name, '--scope', 'user');
  if (!isDone()) return failed ?? refused ?? 'Claude Code left it at another commit, update Claude Code';
}

// Gives what failed, and whether the network looks down. What fails is tried again once at the end, but not when that would only make
// the person wait: without network a single marketplace can take four minutes to give up.
// done: called after each success, and when a signal stops this. It looks at what is there.
async function installPlugins({ sources, moves, todo, updates }, done) {
  const failed = new Map(), finished = new Set();
  const attempt = async name => {
    progress?.begin(name, failed.has(name));
    const start = Date.now(), isNew = !moves.includes(name) && !updates.includes(name);
    recordNow = () => done(name);
    const reason = await (sources[name] ? addMarketplace(name, sources[name], !isNew) : installPlugin(name, isNew));
    recordNow = () => {};
    if (reason) {
      failed.set(name, { reason: isNew ? reason : `${reason} (the version you had stays)`, tried: true, slow: Date.now() - start > MINUTE });
      progress?.fail(name);
      return;
    }
    failed.delete(name);
    finished.add(name);
    done(name);
    progress?.end(name);
    if (!sources[name] && isNew) console.log(`plugin ${name}`);
  };
  const noMarketplace = name => name.includes('@') && failed.has(marketplaceOf(name));

  let down = false;
  for (const name of [...Object.keys(sources), ...updates, ...todo]) {
    // From an older copy of its marketplace, it would not be at the commit.
    if (noMarketplace(name) && pinOf(marketplaceOf(name))) { failed.set(name, { reason: 'its marketplace is missing' }); continue; }
    await attempt(name);
    const tried = [...failed.values()].filter(f => f.tried), slow = tried.filter(f => f.slow).length;
    down = finished.size ? slow > 1 : slow > 0 || tried.length > 2;
    if (down) break;
  }

  const deadline = Date.now() + MINUTE;
  for (const [name, { slow }] of down ? [] : [...failed]) {
    if (!slow && !noMarketplace(name) && Date.now() < deadline) await attempt(name);
  }
  const moved = [...new Set([...moves, ...updates].filter(name => finished.has(name)).map(marketplaceOf))], count = updates.filter(p => finished.has(p)).length;
  if (moved.length) console.log(`plugins: now at the commits this setup reviewed: ${moved.join(', ')}${count ? ` (${count} updated)` : ''}`);
  return { failed, down };
}
// Puts the program of plannotator there with plannotator's own installer, and gives why that failed, or nothing. Its script and, except on
// macOS, what it downloads go in a folder of ours, which cleanUp() removes. The limit is long: 70 to 110 MB.
async function installProgram() {
  let reason;
  isAdding = true;
  progress?.program('runs');
  try {
    ownTemp = fs.mkdtempSync(path.join(os.tmpdir(), `${ID}-`));
    const file = path.join(ownTemp, scriptName), get = download(file), [curl, ...how] = get, [program, ...args] = startProgram(file);
    reason = await tryStart(whereIs(curl), how, { alone: true, limit: 3 * MINUTE, shown: get })
      ?? await tryRun(program, args, { alone: true, limit: 15 * MINUTE, env: { ...startEnv, TMPDIR: ownTemp, TEMP: ownTemp, TMP: ownTemp } });
    if (!reason && !isReviewed()) reason = 'it is not the one that this setup reviewed';
    if (!reason) {
      // One that is there and cannot start, on a Linux without glibc for example, is no program.
      const broken = await tryRun(programFile, ['--version'], { alone: true, limit: MINUTE });
      reason = broken && `${programFile} does not start: ${broken}`;
    }
  } catch (e) { reason ??= e.message; }
  // It was not there before: a later run would take it for one that works.
  if (reason) try { fs.rmSync(programFile, { force: true }); } catch { reason += `. Delete ${programFile}: this setup could not, and the next run would use it`; }
  isAdding = false;
  progress?.program(reason ? 'failed' : 'done');
  return reason;
}
// Puts the skills of plannotator there, or brings them to the commit of its plugin. all: also those that were never there. saves(): called
// before the first write. Gives { actions, lines, files, folders, differ, left }, or { reason }.
async function installSkills(before, all, saves) {
  try {
    const { files: source, left } = skillFiles(claudeDir), plan = planSkills({ claudeDir, before, source, all });
    for (const { f } of plan.actions) mustBeWritable(`${claudeDir}/${f}`);
    if (plan.actions.length) await saves();
    const from = staged.length;
    for (const { f, next, mode } of plan.actions) if (next) stage(target(`${claudeDir}/${f}`), next, mode);
    staged.slice(from).forEach(put);
    for (const { f, verb } of plan.actions) if (verb === 'remove') fs.rmSync(`${claudeDir}/${f}`, { force: true });
    return { ...plan, left };
  } catch (e) { return { reason: e.message }; }
}
// The lines that say what failed.
function linesOf({ failed, down }, { updates }) {
  const line = ([name, { reason }]) => `  ${name}: ${reason}`;
  if (down) return ['not installed: the network looks down, so the marketplaces and plugins after these were not tried.', ...[...failed].filter(([, f]) => f.tried).map(line)];
  if (!failed.size) return [];
  const lines = ['not installed:'];
  for (const entry of failed) {
    if (entry[0].includes('@') && failed.has(marketplaceOf(entry[0]))) continue;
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
  try { rename(`${backups}/${a}`, `${backups}/${b}`); return; } catch (e) { if (e.code !== 'EXDEV') throw e; }
  unfinishedBackup = `${backups}/unfinished`;
  copyTree(`${backups}/${a}`, unfinishedBackup);
  rename(unfinishedBackup, `${backups}/${b}`);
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
// A startup file is not in the Claude dir: its copy is next to the record.
// The profiles of the two PowerShells have the same name, in two folders.
const savedStartup = (folder, file) => `${folder}/${ID}/${file.endsWith('.ps1') ? `${path.basename(path.dirname(file))}-` : ''}${path.basename(file)}`;
// made: only in the backups, see madeOf.
const theirsText = ({ settings, hooks, wrote, folders, made }) => JSON.stringify({ settings, hooks, wrote, folders, made }, null, 2) + '\n';

// What this setup wrote and what was there before, from its record, or from the backups for an install without theirs.json.
function readRecord(fresh, manifest) {
  const { all, dated, original: hasOriginal } = history();
  const own = ourScript(claudeDir, manifest.files);
  const how = { ourScript: own, ourTheme: ourTheme(claudeDir, manifest.files), untracked: !fs.existsSync(manifestFile), theirRtk: hadRtk(claudeDir, looseOf(all, dated).map(id => `${backups}/${id}`)),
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
  delete manifest.band;
  for (const [p, was] of [...plugins]) if (!was?.added || !installed(p)) plugins.delete(p);
  manifest.marketplaces = manifest.marketplaces.filter(knows);
  if (dryRun) return manifest;
  // The manifest is the last one: until then this starts again.
  if (theirs) fs.writeFileSync(theirsFile, theirsText({ settings: theirs.settings, wrote: {}, folders: [] }));
  fs.writeFileSync(manifestFile, manifestText(manifest));
  return manifest;
}
const dateOf = id => new Date(id.replace(/^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)-.*$/, '$1-$2-$3T$4:$5:$6'));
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
  const failed = [], shown = onScreen && follow({ sources: {}, todo: plugins, updates: [] }, false, live, true);
  for (const p of plugins) {
    if (shown) shown.begin(p);
    const reason = await claudePlugin('uninstall', p, '--scope', 'user'), stayed = reason && claudePlugins(claudeDir).installed(p);
    if (stayed) failed.push([p, reason]);
    if (shown) shown[stayed ? 'fail' : 'end'](p);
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
// On a terminal it runs twice: a first time to show what it would do, and again, from what is there then, once the person agreed.
async function goBack({ restore, dryRun: only, skipPlugins, agreed = !onScreen }) {
  const uninstall = restore === undefined, say = sayer(), dryRun = only || !agreed;
  const past = history(), manifest = uninstall ? readManifest(manifestFile) : manifestNow(past, dryRun), id = newId(past);
  const { theirs, how } = readRecord(false, manifest);
  if (onScreen) speak(manifest.speaks);
  const [goal, byUninstall] = marked();
  const commands = uninstall && account ? accountCommands(account).files : [], ourCommands = commands.filter(c => c.state === 'ours');
  const sayCommands = () => { for (const { file, state } of commands) say({ ours: `remove: ${file}`, changed: `kept: ${file}, which you changed` }[state]); };
  const removeCommands = () => ourCommands.forEach(({ file }) => fs.rmSync(file, { force: true }));
  for (const { file } of ourCommands) mustBeWritable(file);
  let line = {}, from = restore, to, fromSettings, own;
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
    to = { dir, files: record.files, settings: record.settings, version: record.version, find, leaves: was };
    fromSettings = find('settings.json') ?? (was('settings.json') ? undefined : null);
    to.theirs = full ? readTheirs(saved) : null;
    // Before an install, or after an uninstall, whose manifest can still name plugins.
    to.clean = !record.files.size && !record.settings.size && !Object.keys(to.theirs?.wrote ?? {}).length;
    // Each install has its own `original`.
    if (!to.clean && !(past.original && past.made === madeOf(from))) own = past.ended.find(id => madeOf(id) === madeOf(from));
  }

  const loose = looseOf(past.all, past.dated);
  const { actions, lines, kept } = planBack({ claudeDir, before: manifest.files, originals: ['original', ...loose].map(d => `${backups}/${d}`), to });
  const start = startOf(past), older = startedOver(past), recorded = !older && madeOf(start) !== '';
  const planSettings = (plugins, marketplaces) => (uninstall
    ? removeSettings(claudeDir, theirs, manifest.settings, { ...how, ourTheme: ourTheme(claudeDir, manifest.files, actions), plugins, marketplaces }, `${backups}/${start}/settings.json`, { recorded, older }) : restoreSettings(claudeDir, fromSettings));
  let settings = planSettings([], []);
  for (const f of [...actions.map(a => a.f), ...(settings.changed ? ['settings.json'] : [])]) mustBeWritable(`${claudeDir}/${f}`);
  for (const file of [manifestFile, theirsFile, `${original}/settings.json`]) mustBeWritable(file);
  const written = uninstall ? snapshots(claudeDir) : [], keepsProgram = manifest.plannotator.added && fs.existsSync(programFile);
  const before = settings;
  const present = claudePlugins(claudeDir), leaving = pluginsToRemove(present, manifest), hasPlugins = leaving.plugins.length + leaving.marketplaces.length > 0;
  const removesPlugins = uninstall && !skipPlugins && hasPlugins, byHand = removesPlugins && !claude;
  const notice = uninstall || to.clean ? planNotice() : undefined, dropsNotice = !!notice && (notice.lines.length > 0 || (notice.record.isThere && !notice.others.length) || notice.others.length < notice.record.accounts.length);
  if (uninstall || to.clean) line = planLine(manifest.plannotator.path, ourCommands.map(c => path.basename(c.file)), uninstall && skipPlugins && present.installed(PLANNOTATOR));
  const installed = manifest.files.size + manifest.settings.size > 0;
  // The command alone still needs a yes.
  if (!actions.length && !settings.changed && !written.length && !removesPlugins && !line.file && !line.heir && !dropsNotice && (agreed || !ourCommands.length) && !(uninstall ? installed || manifest.broken : own || (goal && (!byUninstall || goal === from)))) {
    sayCommands();
    if (onScreen) ourCommands.forEach(({ file }) => notes.push(`${t('removed')}${t('colon')}${short(file)}`));
    say(uninstall ? (ourCommands.length ? `nothing else to remove: this setup is not installed in ${claudeDir}` : `nothing to remove: this setup is not installed in ${claudeDir}`) : `nothing to restore: your files and settings are as they were before ${from}`);
    if (uninstall && hasPlugins) say(`note: its plugins and marketplaces are still there: ${[...leaving.plugins, ...leaving.marketplaces].join(', ')}. Run ./install.sh --uninstall without --skip-plugins to remove them`);
    say(line.says);
    notice?.says.forEach(say);
    if (!dryRun) removeCommands();
    if (!agreed) { await agree({ isNothing: true, what: uninstall ? 'uninstallTitle' : 'restoreTitle' }); return only ? 0 : goBack({ restore, skipPlugins, agreed: true }); }
    // The person removed the last plugins, or an uninstall stopped at its very end.
    if (uninstall && !dryRun && !hasPlugins && !leaving.needed.length && !line.stays) for (const f of [manifestFile, theirsFile]) fs.rmSync(f, { force: true });
    return 0;
  }

  if (dryRun && agreed) console.log(`dry run: nothing is written. This is what the ${task} would do and say.`);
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
    if (settings.lostTheme) say(`note: your theme ${settings.lostTheme.was} goes with this setup. Claude Code now uses ${settings.lostTheme.now ?? 'dark'}: /theme chooses another one`);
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
      const others = unknown(leaving.others, enabledPlugins), sources = unknown(leaving.otherMarketplaces, extraKnownMarketplaces), files = older ? plannotatorFiles(claudeDir, present, [...manifest.files.keys()]).join(', ') : '';
      if (others) say(`kept: plugins that an earlier version of this setup may have added: ${others}. To remove one, run: claude plugin uninstall <name>`);
      if (sources) say(`kept: marketplaces that an earlier version of this setup may have added: ${sources}. To remove one and all its plugins, yours too, run: claude plugin marketplace remove <name>`);
      if (files) say(`kept: what plannotator's own installer added, which an earlier version of this setup may have run: ${files}`);
    }
    const revive = `${herdr}/mods/revive/revive.mjs`;
    // Its own uninstall also takes them out of ~/.claude.
    if (fs.existsSync(revive)) say(`note: the hooks of herdr's revive mod stay. To remove them, ${account || isOther ? 'delete those that run revive.mjs from settings.json' : `run: node "${revive}" uninstall`}`);
    if (account) say(`kept: ${claudeDir}, with its history and its login`);
  } else {
    say(settings.changed ? `${settings.goes ? 'remove' : 'restore'}: settings.json` : '');
    say('note: plugins and marketplaces are not touched');
  }
  sharing(actions, settings).forEach(say);
  say(line.says);
  notice?.says.forEach(say);
  const sharers = (uninstall || to.clean) && fs.existsSync(programFile) && (manifest.plannotator.added || present.installed(PLANNOTATOR)) ? programUsers() : [];
  // Its record goes to one of them, so that the last uninstall still says how to remove it.
  const programHeir = uninstall && manifest.plannotator.added ? heirOf(sharers, 'added') : undefined;
  if (sharers.length) say(`kept: ${programFile}, the program of plannotator, also used by ${sharers.map(short).join(', ')}`);
  else if (keepsProgram && (uninstall || to.clean)) say(`kept: ${programFile}, the program of plannotator. To remove it, run: ${line.file ? '~/.local/bin/' : ''}plannotator uninstall`);
  const time = !uninstall && (DATED.test(from) ? from : madeOf(from)), isFirst = !uninstall && !DATED.test(from);
  // How many plugins stay. The same rows before and after.
  const facts = (left = 0) => ({ actions, settings: before, linesIn: [...new Set([line.file, ...(notice?.lines ?? []).map(l => l.file)].filter(Boolean))].map(short), ...(uninstall ? { commands: ourCommands.map(c => short(c.file)), plugins: removesPlugins && !byHand ? leaving.plugins.length - left : 0, left: whatIsHere().yours, backups: short(`${folder}/backups`) }
    : { backup: short(backup), from: { isFirst, isLast: from === past.dated[past.dated.length - 1], time: !isFirst && dateOf(time) } }) });
  if (!agreed) {
    // The backup has no name yet.
    const stay = [...kept, ...(uninstall ? whatIsHere().settings_differ.filter(key => !settings.keys.includes(key)) : [])], shown = { ...facts(), kept: stay, backup: short(`${folder}/backups`) }, files = verb => unitsOf(actions, verb), plugins = removesPlugins && !byHand ? [...leaving.plugins, ...leaving.marketplaces] : [];
    const goes = await agree({
      dryRun: only, goes: t(uninstall ? 'remove' : 'restoreIt'), title: t(uninstall ? 'uninstallOf' : 'restoreOf', short(claudeDir)), foot: [], facts: () => (uninstall ? uninstallRows : restoreRows)(shown),
      rows: () => [
        [t('removed'), [...files('remove'), ...(shown.commands ?? []), ...written.filter(f => !f.includes('/')), ...(written.some(f => f.includes('/')) ? ['statusline-sessions/'] : []), ...(uninstall ? before.keys.filter(key => !before.back.includes(key)) : []), ...plugins].join(', ')],
        [t(uninstall ? 'putBack' : 'restored'), [...files('restore'), ...(uninstall ? before.back : before.keys)].join(', ')], [t('kept'), stay.join(', ')],
      ],
    });
    return goes ? goBack({ restore: from, skipPlugins, agreed: true }) : 0;
  }
  if (dryRun) return 0;

  stopped = UNCHANGED;
  unfinishedBackup = `${backups}/unfinished`;
  fs.rmSync(unfinishedBackup, { recursive: true, force: true });
  removeMoved();
  removeOldTemps(commands);
  await makeBackup(unfinishedBackup, { files: [...ownFiles(claudeDir, manifest.files), ...actions.map(a => a.f)], settings, theirs });
  for (const file of new Set([line.file, ...(notice?.lines ?? []).map(l => l.file)].filter(Boolean))) copy(file, savedStartup(unfinishedBackup, file));
  for (const { f, next, mode, exact } of actions) {
    await breathe();
    if (next) stage(target(`${claudeDir}/${f}`), next, mode, exact);
  }
  // Started again, an uninstall keeps the name of the backup its first attempt made.
  if (!uninstall) mark(from);
  else if (!byUninstall || !past.dated.includes(goal)) mark(`${id} uninstall`);
  await breathe();
  rename(unfinishedBackup, backup);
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
  if (line.file) try { removeLine(manifest.plannotator.path); } catch { say(stuckLine(line.file)); line = {}; }
  if (notice) removeNotice(notice, say);

  let missing = [];
  if (removesPlugins && !byHand) {
    missing = await removePlugins(leaving);
    if (onScreen) showBelow();
    const now = claudePlugins(claudeDir);
    settings = planSettings(leaving.plugins.filter(p => !now.installed(p)), leaving.marketplaces.filter(m => !now.knows(m)));
    settings.write();
  }

  // The record of what is there now. The plugins that are left can still be removed later on.
  const now = claudePlugins(claudeDir), record = { pins: manifest.pins, band: to && manifest.band, speaks: manifest.speaks, plannotator: { ...manifest.plannotator }, ...(to
    ? { version: to.version, files: to.files, settings: to.settings, plugins: manifest.plugins, marketplaces: manifest.marketplaces }
    : { files: new Map(), settings: new Map(), plugins: new Map(leaving.plugins.filter(now.installed).map(p => [p, { added: true }])),
      marketplaces: [...leaving.marketplaces, ...leaving.needed].filter(now.knows) }) };
  // The next install brings them again, as the other files.
  if ([...manifest.files.keys()].some(isSkill) && ![...record.files.keys()].some(isSkill)) record.plannotator.noSkills = true;
  if ((uninstall || to.clean) && !line.stays) delete record.plannotator.path;
  if (programHeir) delete record.plannotator.added;
  for (const [file, key] of [[line.heir, 'path'], [programHeir, 'added']]) {
    if (!file) continue;
    const heir = readManifest(file);
    put(stageText(file, manifestText({ ...heir, plannotator: { ...heir.plannotator, [key]: manifest.plannotator[key] } })));
  }
  const keeps = record.files.size + record.settings.size + record.plugins.size + record.marketplaces.length > 0 || !!line.stays;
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
  if (onScreen) {
    closeStage();
    const left = missing.length || byHand ? 1 : 0, end = { ...facts(missing.length), notes: takeNotes(), run: whole };
    if (uninstall) uninstalled({ ...end, isDone: !left });
    else restored(end);
    return left;
  }
  console.log('done: restart running Claude Code sessions');
  console.log(uninstall ? `backups: your files as they were are in ${backups}. You can delete that folder. Until then, ./install.sh --restore brings the files and settings of this setup back`
    : `backup: the state before this restore is in ${backup}. ./install.sh --restore goes back to it`);
  return missing.length || byHand ? 1 : 0;
}

async function main() {
  let lang, claudeLang, asLines = false, onlyDoctor = false, skipPlugins = false, dryRun = false, replace = false, uninstall = false, here = false, restore;
  const take = [];
  while (options.length) {
    const option = options.shift();
    if (option === '--help') { print(usage); return 0; }
    if (option === '--doctor') onlyDoctor = true;
    else if (option === '--dry-run') dryRun = true;
    else if (option === '--replace') replace = true;
    else if (option === '--skip-plugins') skipPlugins = true;
    else if (option === '--here') here = true;
    else if (option === '--plain') asLines = true;
    else if (option === '--uninstall') uninstall = true;
    else if (option === '--restore') restore = options[0] && !options[0].startsWith('-') ? options.shift() : '';
    else if (option.startsWith('--restore=')) restore = option.slice('--restore='.length);
    else if (option === '--lang' || option.startsWith('--lang=')) {
      lang = option === '--lang' ? options.shift() : option.slice('--lang='.length);
      if (!lang) { console.error('--lang needs a value: en or fr'); return 1; }
    } else if (option === '--claude-lang' || option.startsWith('--claude-lang=')) {
      claudeLang = languageName(option === '--claude-lang' ? options.shift() : option.slice('--claude-lang='.length));
      if (!claudeLang || ![...claudeLang].every(c => LANGUAGE_SIGNS.test(c) || /\d/.test(c))) { console.error('--claude-lang needs the name of a language: en, fr or any other, such as italian'); return 1; }
    } else if (option === '--take' || option.startsWith('--take=')) {
      const names = ((option === '--take' ? options.shift() : option.slice('--take='.length))?.split(',') ?? ['']).map(name => fileName(name) ?? name);
      const keys = settingKeys(), files = fileNames(), unknown = names.filter(name => !files.includes(name) && !keys.some(key => covers(name, key)));
      if (unknown.length) {
        console.error(`--take does not know "${unknown.join(', ')}". It takes all, or some of: ${keys.join(', ')}. A name such as hooks takes all that starts with it. It also takes these files, which all leaves alone: ${files.join(', ')}`);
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
  if (onlyDoctor) { console.log(JSON.stringify({ version: ownVersion, ...doctor(claudeDir, claude), ...whatIsHere() }, null, 2)); return 0; }
  useTerminal({ both: terminal === '2', asLines });
  if (terminal === '2') useScreen();
  // The record can be written before the other checks, and Claude Code writes in plugins/ when it adds or removes some.
  const inPlugins = skipPlugins || restore !== undefined ? [] : ['installed_plugins.json', 'known_marketplaces.json', 'cache', 'marketplaces'].map(f => `plugins/${f}`);
  for (const file of [...['settings.json', ...inPlugins].map(f => `${claudeDir}/${f}`), manifestFile, theirsFile, `${original}/settings.json`]) refuseShared(file);
  for (const dir of [ID, OLD_ID].map(name => `${claudeDir}/${name}`)) {
    // A link to a folder is fine.
    if (fs.lstatSync(dir, { throwIfNoEntry: false }) && !fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) throw new Action(`${dir} is not a folder, nor a link to one, and the record and backups of this setup go there: repair it or move it away, then run the same command again`);
  }
  if (account && envDir && path.resolve(envDir) !== path.resolve(claudeDir)) console.log(`note: CLAUDE_CONFIG_DIR is set, but --account wins: this is about ${claudeDir}`);
  const chosen = [uninstall && '--uninstall', restore !== undefined && '--restore'].filter(Boolean);
  const others = [take.length && '--take', replace && '--replace', lang && '--lang', claudeLang && '--claude-lang'].filter(Boolean);
  if (chosen.length && chosen.length + others.length > 1) { console.error(`${[...chosen, ...others].slice(0, 2).join(' and ')} cannot be used together`); return 1; }
  if (chosen.length) {
    task = chosen[0].slice(2);
    command = `./install.sh ${chosen[0]}${restore ? ` ${restore}` : ''}`;
    return goBack({ restore, dryRun, skipPlugins });
  }
  // The commands in settings.json hold this path. An install that is already there can still be removed.
  if (breaksQuotes(path.resolve(claudeDir))) throw new Action(`${claudeDir} has a $, a \` or a " in its path, which the shell that runs the status line and the hooks would not read as it is: rename that folder, or set CLAUDE_CONFIG_DIR to another one, then start the installer again`);
  const wanted = { lang, claudeLang, take, replace, skipPlugins, dryRun };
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
      if (dryRun && terminal !== '2') { if (elsewhere.length && await askUpdate(short(claudeDir), elsewhere.map(a => short(a.dir)))) return await updateAll(elsewhere); }
      else code = await questions(wanted, elsewhere);
    } finally { stopAsking(); }
    if (code !== undefined) return code;
  }
  asks = false;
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

// Whether a file is still in the Claude dir after these actions.
const keepsAfter = actions => f => fs.existsSync(`${claudeDir}/${f}`) && !actions.some(a => a.verb === 'remove' && a.f === f);

// What an install finds here, for --doctor and for the questions: names and counts, never a value.
function whatIsHere(claudeLang) {
  const { manifest, first, theirs } = readState(true);
  const { differ, actions } = planFiles({ claudeDir, lang: 'en', before: manifest.files, made: theirs.folders });
  // As if the files were all taken: the status line of this setup is one of them.
  const settings = plan(claudeDir, { ourScript: () => true, keeps: keepsAfter(actions), take: [], before: manifest.settings, first, wrote: theirs.wrote, theirs: theirs.settings, reading: true, claudeLang });
  const yours = { ...countTheirs(claudeDir, ownFiles(claudeDir, manifest.files), differ), ...Object.fromEntries(Object.entries(settings.theirs).filter(([, n]) => n)) };
  return {
    state: isHere(manifest) ? 'installed' : Object.keys(yours).length || differ.size || settings.differ.length || !settings.empty ? 'own_config' : 'new',
    installed_version: manifest.version ?? null,
    files_differ: [...differ.keys()],
    settings_differ: settings.differ,
    yours,
    other_accounts: otherDirs().map(dir => ({ claude_dir: dir, installed: hasSetup(dir) })),
  };
}

// The lines that differ between a file of the person, or those of a folder, and the ones of this setup.
function showDifference(name) {
  const { manifest, theirs } = readState(true), files = planFiles({ claudeDir, lang: 'en', before: manifest.files, made: theirs.folders }).differ.get(name);
  return files.flatMap(f => {
    const both = [fs.realpathSync(`${claudeDir}/${f}`), shippedFile(f)];
    const { stdout } = spawnSync('git', ['diff', '--no-index', '--no-ext-diff', '--no-textconv', '--no-color', '--ignore-cr-at-eol', '--unified=0', '--', ...both], { cwd: nodeDir, encoding: 'utf8' });
    const lines = stripVTControlCharacters(stdout ?? '').split('\n'), at = lines.findIndex(l => l.startsWith('@@'));
    const changed = at < 0 ? both : lines.slice(at).filter(l => /^[-+]/.test(l)).map(l => `${l[0]} ${l.slice(1)}`.replace(/\t/g, '  ').replace(/\p{Cc}/gu, '').trimEnd());
    return [...(files.length > 1 ? [`${f}:`] : []), ...changed];
  });
}

// What a run told by another one knows already: the language of the texts, and that the person said yes to this account.
const told = process.env.VOLCHAN_CODE_SPEAKS;
const COUNTS = { skills: countOf('skills'), commands: countOf('commands'), plugins: allPlugins.length };

// The files of the skills of plannotator that a run changes, as far as the copy of their source that is here says. program: it comes with
// this run.
function skillActions({ record: { files, plannotator }, settings, skipPlugins, wanted: { todo } }, program) {
  const all = !!plannotator.noSkills && (settings.enabled(PLANNOTATOR) || todo.includes(PLANNOTATOR)) && (program || programState(onPath) !== 'missing');
  if (skipPlugins || !(all || [...files.keys()].some(isSkill))) return [];
  try { return planSkills({ claudeDir, before: files, source: skillFiles(claudeDir).files, all }).actions; } catch {}
  return all ? skillNames.map(name => ({ verb: 'add', f: `skills/${name}/SKILL.md` })).filter(({ f }) => !fs.existsSync(`${claudeDir}/${path.dirname(f)}`)) : [];
}
// herdr's revive mod adds its hooks itself, at each run.
const lacksRevive = ({ revive, revivesGrok, settings }) => fs.existsSync(revive) && !revivesGrok && !(settings.exists && fs.readFileSync(`${claudeDir}/settings.json`, 'utf8').includes('revive.mjs'));
// All the files that a run changes, for the person.
const linesFor = files => files.map(file => t('noticeLine', short(file)));
const everyFile = (ready, { program, notice } = {}) => [...ready.actions, ...linesFor(notice?.wants ? notice.files : []).map(f => ({ verb: 'add', f })), ...(lacksRevive(ready) ? [{ verb: 'add', f: t('reviveHooks') }] : []), ...(ready.hidesBand ? [{ verb: 'add', f: BAND.file }] : []), ...ready.newCommands.map(({ verb, file }) => ({ verb, f: short(file) })), ...skillActions(ready, program)];

// What a run that is no first install would change, then the yes of the person, in the same window for all of them. Nothing is written before
// it. After speak(). isNothing: nothing to change, so nothing to ask. what: for the title that takes the place of the window then. rows: of the
// details. Gives false for a dry run, which goes no further.
async function agree({ isNothing, what, rows, dryRun, goes, ...screen }) {
  asks = true;
  await openStage(COUNTS, { still: true, again: !!told });
  try {
    if (isNothing) { closeStage(); title(short(claudeDir), t(what)); return true; }
    for (let choice; (choice = await askChanges({ ...screen, goes: dryRun ? undefined : goes })) !== 'go';) {
      if (choice === 'd') await reading(t('whatChanges'), table([...rows(), ...notes.map((note, i) => [i ? '' : t('notes'), note])]));
      else if (dryRun) {
        closeStage();
        previewed({ facts: screen.facts(), notes: takeNotes(), run: whole, command: whole(['./install.sh', ...typed.filter(o => o !== '--dry-run').map(o => (/^[\w./,=-]+$/.test(o) ? o : quoted(o)))].join(' ')) });
        return false;
      } else { takeNotes(); throw new Cancelled(); }
    }
    return true;
  } finally { stopAsking(); asks = false; }
}

// The question about a new version, once for this machine. An update has no other question, so it opens the window for it.
async function askAboutNotice(wanted, notice = noticeNow(), more = {}) {
  if (!notice?.asks) return true;
  if (!asks) { asks = true; await openStage(COUNTS, { still: true, again: !!told }); }
  const files = notice.files.map(f => f.file), { key, place } = await askNotice({ files: files.map(short), wants: wanted.notice?.wants, ...more });
  if (!key) wanted.notice = { wants: place === 0, files };
  return !key;
}

// An update, or any dry run of an install. known: the language of another account.
async function review(wanted, ready, known) {
  const { manifest, changing, updating, wanted: { sources, todo, updates, waiting } } = ready, folder = short(claudeDir), { dryRun } = wanted;
  speak(told ?? manifest.speaks ?? known);
  if (!dryRun && !wanted.take.length && !wanted.replace) await askAboutNotice(wanted);
  const actions = everyFile(ready, wanted);
  const isMoving = moveState(true) !== state;
  notesOf(ready).forEach(line => console.log(line));
  // Another version is written in the record, even alone.
  const isNothing = !changing && !isMoving && manifest.version === ownVersion && ![actions, todo, updates, Object.keys(sources), dryRun ? waiting : []].some(list => list.length);
  isAgreed = await agree({
    isNothing, dryRun, what: 'updateTitle', goes: t('update'), title: t(updating || manifest.version ? 'updateOf' : 'installIn', folder), facts: room => changesOf(ready, { actions, from: manifest.version, to: ownVersion }, room), rows: () => rowsOf(ready, { ...wanted, isUpdate: true }),
    foot: [...[olderThan(manifest), manifest.broken].filter(Boolean).map(stays), ...aboutChanges(ready, has('git') ? t('orNewer', PINS_SINCE.join('.')) : 'git')],
  }) && !isNothing;
  if (dryRun && isNothing) upToDate(whole);
  return dryRun ? 0 : undefined;
}

// Asks what the options do not say on a first install, and adds the answers to `wanted`. An update only asks for a yes. elsewhere: the
// accounts that have this setup, when this config does not. Gives an exit code when there is nothing left to do.
async function questions(wanted, elsewhere) {
  const options = { ...wanted }, prepared = () => prepare({ ...wanted, dryRun: true }), folder = short(claudeDir);
  let known;
  // The setup is on this machine: no opening, and its language is known.
  if (elsewhere.length) {
    asks = true;
    try { known = readManifest(`${stateOf(elsewhere[0].dir)}/manifest.json`).speaks; } catch {}
    speak(known);
    await openStage(COUNTS, { still: true });
    if (await askUpdate(folder, elsewhere.map(a => short(a.dir)))) return updateAll(elsewhere);
  }
  // What stops an install stops it before the first question. What is wrong in a config to leave alone does not matter to the others.
  let ready = prepared();
  if (wanted.dryRun || whatIsHere().state === 'installed') return terminal === '2' ? review(wanted, ready, known) : undefined;
  asks = true;
  if (!elsewhere.length) speak(told);
  await openStage(COUNTS, { again: !!told });
  // The options say it all.
  if (wanted.lang && wanted.claudeLang && (wanted.take.length || wanted.replace)) { isNew = true; return; }
  const asked = [!told && 'texts', !wanted.lang && !fs.existsSync(`${claudeDir}/statusline/lang`) && 'lang', !wanted.claudeLang && 'claude'].filter(Boolean);
  const theirs = ready.settings.theirLanguage;
  const answer = async at => {
    const { lang, claudeLang } = await languages({ asked, theirs, at });
    Object.assign(wanted, { speaks: ['en', 'fr'][spoken()], lang: options.lang ?? lang, claudeLang: options.claudeLang ?? claudeLang });
    ready = prepared();
  };
  const { state } = whatIsHere();
  // Only when nothing says otherwise: without curl, plannotator's installer cannot work.
  const mayAsk = !wanted.take.length && !wanted.replace, comes = ready.wanted.todo.includes(PLANNOTATOR), found = programState(onPath);
  const asksProgram = mayAsk && comes && found === 'missing' && has('curl');
  // The program can be there already, as after an uninstall: then only the line for the PATH is asked about.
  const lacksLine = mayAsk && (comes || ready.was.enabled(PLANNOTATOR)) && found === 'offPath';
  const shell = (asksProgram && !onPath) || lacksLine ? startup() : undefined, pathFile = shell && !shell.isThere ? shell.file : undefined;
  const hasQuestion = asksProgram || (lacksLine && !!pathFile);
  const notice = mayAsk ? noticeNow() : undefined, steps = [hasQuestion && 'plannotator', notice?.asks && 'newVersions'];
  goThrough(asked.length && 'languages', ...(state === 'new' ? [...steps, 'summary'] : ['yourConfig', ...steps]), 'theInstall');
  await answer();
  isNew = true;
  if (wanted.take.length || wanted.replace) return;

  const canGoBack = asked.length > 0, goBack = () => answer(asked.length - 1);
  // Gives false when the person goes back to the question before.
  const program = async hasPast => {
    if (!hasQuestion) return true;
    const screen = { folder: short(path.posix.dirname(programFile)), startup: pathFile && short(pathFile), canGoBack: hasPast };
    const { key, place } = await (asksProgram ? askProgram({ ...screen, release, skills: skillNames.length, callable: callable.length, wants: wanted.program }) : askPathLine({ ...screen, wants: wanted.addsLine }));
    if (!key) {
      const yes = place === 0;
      Object.assign(wanted, asksProgram ? { program: yes } : { addsLine: yes }, { pathFile: yes ? pathFile : undefined });
    }
    return !key;
  };
  const extras = async (hasPast, isBack) => {
    for (let at = isBack && notice?.asks ? 1 : 0; at < 2;) {
      if (at === 0) { if (!await program(hasPast)) return false; at = 1; }
      else if (await askAboutNotice(wanted, notice, { canGoBack: hasPast || hasQuestion })) at = 2;
      else if (hasQuestion) at = 0;
      else return false;
    }
    return true;
  };
  if (state === 'new') {
    while (!await extras(canGoBack)) await goBack();
    if (told) return;
    const screen = () => {
      const { lang, signedIn, wanted: { todo, theirs } } = ready, step = 'summary', keys = { ...(todo.length && { d: 'details' }), ...((canGoBack || steps.some(Boolean)) && { left: 'back' }) };
      if (account) return { step, title: t('secondNamed', account), note: t('notChanged', short(firstDir)), facts: [...aboutAccount(account, { plugins: todo.length, signedIn }), lineFact(lang)], action: t('create'), keys };
      return { step, title: t('goes', folder), note: t('empty'), facts: planOf(ready, { claudeLang: wanted.claudeLang, sources: pluginSources(todo, theirs), all: todo.length === allPlugins.length, program: wanted.program, skills: skillNames.length, startup: wanted.addsLine && short(wanted.pathFile), notice: wanted.notice?.wants && wanted.notice.files.map(short) }), action: t('install'), foot: [t('later')], keys };
    };
    for (;;) {
      const now = screen(), { key } = await ask(() => now);
      if (!key) return;
      if (key === 'd') await reading(t('whatInstall'), details(ready, wanted));
      else {
        if (!steps.some(Boolean)) await goBack();
        while (!await extras(canGoBack, true)) await goBack();
      }
    }
  }
  for (;;) {
    const here = whatIsHere(wanted.claudeLang), choice = await askMenu(ready, here, { folder, backup: short(ready.backup), canSeparate: account === undefined, canGoBack });
    if (choice === 'left') await goBack();
    else if (choice === 'd') await reading(t('whatMerge'), details(ready));
    else if (choice === 'separate') return separate(ready.lang, wanted);
    else {
      const take = choice === 'choose' ? await choose(taken => differences(here, ready.settings, taken)) : [];
      if (!await extras(true)) continue;
      Object.assign(wanted, { replace: choice === 'replace', take });
      return;
    }
  }
}
// Every name of what an install, Merge or an update does. isUpdate: it also says what stays.
const details = (ready, options = {}) => table(rowsOf(ready, options));
function rowsOf(ready, { program, pathFile, notice, isUpdate }) {
  const { settings, differ, wanted: { todo, updates, theirs } } = ready, actions = everyFile(ready, { program, notice }), files = verb => unitsOf(actions, verb, differ);
  const sources = pluginSources([...todo, ...(isUpdate ? updates : [])], theirs);
  const added = [[...files('add'), ...[program && programFile, pathFile, notice && !fs.existsSync(noticeFolder) && `${noticeFolder}/`].filter(Boolean).map(short)], settings.added];
  return [
    ...(isUpdate ? [[t('Added'), added.flat().join(', ')]] : [[t('files'), added[0].join(', ')], [t('settings'), added[1].join(', ')]]),
    [t('updated'), [...files('update'), ...settings.updated, ...unnamed(settings), ...updates.map(name => name.replace(/@.*/, ''))].join(', ')], [t('replaced'), files('replace').join(', ')], [t('removed'), [...files('remove'), ...settings.gone, ...settings.removed].join(', ')],
    ...(isUpdate ? [[t('kept'), [...[...differ.values()].flat(), ...settings.differ].join(', ')]] : []),
    [t('asksBefore'), settings.rules.ask.join(', ')], [t('refuses'), settings.rules.deny.length ? t('refusesFact') : ''],
    ['Plugins', pluginSources(todo, theirs).flatMap(s => s.plugins).join(', ')], ['Sources', sources.map(({ from, commit, isTheirs }) => (commit && !isTheirs ? `${from}#${commit.slice(0, 7)}` : from)).join(', ')],
  ];
}
// taken: the answers so far. Without the script of this setup, its line in settings.json has nothing to run.
const differences = (here, settings, taken) => [
  ...here.files_differ.map(name => ({ name, diff: () => showDifference(name) })),
  ...here.settings_differ.filter(name => name !== 'statusLine' || taken.get('statusline/') !== false)
    .map(name => ({ name, yours: settings.value(name) ?? '…', ours: simpleValue(name) ?? (name === 'statusLine' ? lineScript : '…') })),
];

// Asks for the name of a second account, then starts again for it: that run does the rest.
async function separate(lang, { claudeLang, skipPlugins }) {
  const name = await askName(name => {
    if (!NAME.test(name)) return t('badName');
    const dir = `${home}/.claude-${name}`;
    if (realPath(dir) === realPath(claudeDir) || hasSetup(dir)) return t('usedName', short(dir));
    try { checkAccountDir(dir); } catch (e) { if (e instanceof Action) return t(fs.lstatSync(dir).isDirectory() ? 'takenName' : 'usedName', short(dir)); throw e; }
    const { taken } = accountCommands(name);
    if (taken) return t('usedName', short(taken));
  }, { folder: short(claudeDir), plugins: skipPlugins ? 0 : allPlugins.length });
  return startFor({ name, update: `./install.sh --account ${name}` }, ['--lang', lang, '--claude-lang', claudeLang]);
}

// Starts again with the same options, for one of accountsWithSetup(). Gives the exit code.
function startFor({ name, dir, update }, more = []) {
  stopAsking();
  leaveScreen();
  asks = onScreen = false;
  const [script, , ...programs] = process.argv.slice(1, 7), env = { ...process.env, VOLCHAN_CODE_STARTED: update, VOLCHAN_CODE_SPEAKS: ['en', 'fr'][spoken()] };
  if (!name && dir === `${home}/.claude`) delete env.CLAUDE_CONFIG_DIR;
  else if (!name) env.CLAUDE_CONFIG_DIR = dir;
  const args = [script, name ? firstDir : dir, ...programs, ...given.filter(o => o !== '--here'), ...more, ...(name ? ['--account', name] : [])];
  const { status, signal, error } = spawnSync(process.execPath, args, { stdio: 'inherit', env });
  if (error) throw error;
  return status ?? { SIGINT: 130, SIGTERM: 143, SIGHUP: 129 }[signal] ?? 1;
}
// A plugin that failed does not stop the others. What the person must do does: it stays the last line.
async function updateAll(accounts) {
  const saysWhich = !onScreen;
  let code = 0;
  for (const [i, one] of accounts.entries()) {
    // The next one draws from the first row: the end of the one before goes up.
    if (i && !saysWhich && !plain) print('\n'.repeat(process.stdout.rows - 1));
    if (saysWhich) console.log(`\nUpdating ${short(one.dir)}`);
    code = startFor(one) || code;
    if (code > 1) break;
    // A signal waits while an account is updated: it is handled here, before the next one.
    await breathe(); await breathe();
  }
  return code;
}

const hasBandFile = () => !!fs.lstatSync(`${claudeDir}/${BAND.file}`, { throwIfNoEntry: false });
// What an install would do. All that could stop it midway is checked here, before the first write.
function prepare({ lang, claudeLang, speaks, take, replace, skipPlugins, dryRun }) {
  if (!has('git') && !gitCommand) throw new Action(`install git, ${again}`);
  if (!claude) throw new Action(`install Claude Code${inside} (https://code.claude.com), ${again}`);

  const { taken, files: commands } = account ? accountCommands(account) : { files: [] };
  if (taken) throw new Action(`${taken} is not from this setup, which needs that name for its command: choose another name for the account, or move it away and run the same command again`);
  const newCommands = commands.filter(c => c.verb), signedIn = fs.existsSync(`${claudeDir}/.claude.json`);
  for (const { file } of newCommands) mustBeWritable(file);

  // Status line language: --lang, else keep the previous choice, else English.
  const langFile = `${claudeDir}/statusline/lang`;
  mustBeWritable(langFile);
  if (!lang && fs.existsSync(langFile)) lang = fs.readFileSync(langFile, 'utf8').replace(/\s/g, '');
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
  const { actions, lines, files, folders, differ, noted } = planFiles({ claudeDir, lang, replace, take, before: manifest.files, made: theirs.folders });
  const ownScript = f => files.has(f), keeps = keepsAfter(actions);
  if (replace) take = [...take, 'all'];
  const settings = plan(claudeDir, { ourScript: ownScript, keeps, take, before: manifest.settings, first, wrote: theirs.wrote, theirs: theirs.settings, claudeLang });
  const was = claudePlugins(claudeDir);
  const wanted = skipPlugins ? { record: was.exists ? manifest.plugins : new Map(), pins: manifest.pins, todo: [], sources: {}, moves: [], updates: [], waiting: [], theirs: [], said: [] }
    : planPlugins(was, manifest, first ? updating : startedOver(past), () => has('git') && takesPins());
  const record = { version: ownVersion, files, settings: settings.record, plugins: wanted.record, marketplaces: manifest.marketplaces.filter(was.knows), pins: wanted.pins, speaks: speaks ?? manifest.speaks, plannotator: { ...manifest.plannotator } };
  // Its skills come with its program, now or at the next run that finds it.
  if (wanted.todo.includes(PLANNOTATOR) && !manifest.plugins.has(PLANNOTATOR)) record.plannotator.noSkills = true;
  // Version 1.0.0 and older forgot the file once the person removed it: only the backups still name it then.
  record.band = manifest.band || hasBandFile() || (!first && past.dated.some(id => readManifest(recordOf(id, 'manifest.json')).band)) || undefined;
  const hidesBand = !record.band && !skipPlugins && (was.enabled(BAND.plugin) || wanted.todo.includes(BAND.plugin));
  for (const f of [...actions.map(a => a.f), ...(hidesBand ? [BAND.file] : [])]) mustBeWritable(`${claudeDir}/${f}`);
  const changing = first || actions.length > 0 || settings.changed || !!manifest.broken;
  return { changing, skipPlugins, lang, differ, noted, commands, newCommands, signedIn, revive, revivesGrok, manifest, first, theirs, updating, id, backup, actions, lines, folders, ownScript, keeps, take, settings, was, wanted, hidesBand, record };
}

const olderThan = manifest => isOlder(ownVersion, manifest.version) && `warn: version ${manifest.version} was installed here, and ${ownVersion} is older. If you did not ask for it, see https://github.com/volchan/volchan-code/releases`;
// What to know about this plan, for the output of a run and the details of an update.
function notesOf({ manifest, lines, settings, actions, wanted }) {
  const oldRtk = [settings.dropsRtk && 'hook', actions.some(a => a.verb === 'remove' && /\brtk\.md$/i.test(a.f)) && 'guide'].filter(Boolean);
  const sharers = wanted.todo.includes(PLANNOTATOR) && programState(onPath) !== 'missing' ? programUsers() : [];
  return [
    olderThan(manifest), manifest.broken, ...lines,
    oldRtk.length && `note: this setup no longer adds rtk, so the ${oldRtk.join(' and ')} it had added ${oldRtk.length > 1 ? 'are' : 'is'} removed. An rtk you set up yourself stays`,
    settings.gone.length && `note: herdr-open-url is no longer here, so the settings this setup had added for it are removed: ${settings.gone.join(', ')}. They come back with it`,
    ...wanted.said,
    sharers.length && `note: the program of plannotator is also used by ${sharers.map(short).join(', ')}: it is kept as it is`,
    ...sharing(actions, settings),
    // install.sh also finds it elsewhere, which Claude Code does not.
    process.platform === 'win32' && !has('node') && `note: node is not on your PATH, so the status line and the hooks do not run. Add this folder to it, then restart Claude Code: ${nodeDir}`,
    wanted.todo.includes('caveman@caveman') && !runsShellHooks() && 'note: the hooks of the caveman plugin need Git Bash, which is not here, so it does not start by itself. Git for Windows brings it: https://git-scm.com',
  ].filter(Boolean);
}

async function install(options) {
  const { skipPlugins, dryRun, program: addsProgram, pathFile } = options;
  if (dryRun) console.log('dry run: nothing is written. This is what the install would do and say.');
  // What could stop the install is checked before the first write, which this is.
  else prepare({ ...options, dryRun: true });
  const folder = moveState(dryRun);
  const ready = prepare(options);
  const { commands, newCommands, signedIn, revive, revivesGrok, manifest, first, theirs, updating, id, backup, actions, folders, ownScript, keeps, take, was, wanted, hidesBand, record, changing } = ready;
  let { settings } = ready, hasNewSkills = false;
  const say = sayer();
  const saved = actions.filter(a => fs.existsSync(`${claudeDir}/${a.f}`));
  const announceBackup = () => say(`backup: the files this install replaces are in ${dryRun ? `${folder}/backups${first ? '/original' : ''}` : backup}`);
  for (const { verb, f } of actions) if (dryRun || verb === 'remove') say(`${verb}: ${f}`);
  if (dryRun && hidesBand) say(`add: ${BAND.file}`);
  if (dryRun && record.plannotator.noSkills && !skipPlugins && programState(onPath) !== 'missing') for (const name of skillNames) if (!fs.existsSync(`${claudeDir}/skills/${name}`)) say(`add: skills/${name}/`);
  for (const { verb, file } of newCommands) say(`${verb}: ${file}`);
  for (const { state, file } of commands) if (state === 'changed') say(`kept: ${file}, which you changed. To take the one of this setup, delete it, then run ./install.sh again`);
  notesOf(ready).forEach(say);
  const hadSettings = settings.exists, savesSettings = settings.changed && hadSettings;
  if (dryRun) {
    if (saved.length || savesSettings) announceBackup();
    say(`settings: ${settings.keys.join(', ') || 'no change'}`);
    settings.said.forEach(say);
    if (!skipPlugins) {
      say(`marketplaces: ${Object.keys(wanted.sources).join(', ') || 'none to add'}`);
      say(`plugins: ${wanted.todo.join(', ') || 'none to add'}`);
      if (wanted.updates.length) say(`plugins to bring to the commits this setup reviewed: ${wanted.updates.join(', ')}`);
      if (wanted.waiting.length) say(`plugins that need ${has('git') ? `Claude Code ${PINS_SINCE.join('.')} or newer` : 'git'}: ${wanted.waiting.join(', ')}`);
    }
    if (noticeNow() && !fs.existsSync(noticeFolder)) say(`add: ${noticeFolder}/`);
    if (fs.existsSync(revive) && !revivesGrok) say("herdr: the install of its revive mod's hooks");
    if (updating) sayOthers();
    return 0;
  }

  stopped = UNCHANGED;
  fs.mkdirSync(claudeDir, { recursive: true });
  removeMoved();
  removeOldTemps(commands);
  const saveState = async () => {
    unfinishedBackup = `${backups}/unfinished`;
    fs.rmSync(unfinishedBackup, { recursive: true, force: true });
    await makeBackup(unfinishedBackup, { files: [...ownFiles(claudeDir, manifest.files), ...saved.map(a => a.f)], settings, theirs, made: first ? id : undefined });
  };
  const nameBackup = () => { rename(unfinishedBackup, backup); unfinishedBackup = ''; };
  // For what changes after the plugins.
  const saveLater = async () => { if (!fs.existsSync(backup)) { await saveState(); nameBackup(); announceBackup(); } };
  if (changing) {
    if (saved.length || savesSettings) announceBackup();
    await saveState();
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
  if (changing) nameBackup();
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
  const gone = [...manifest.files.keys()].filter(f => !record.files.has(f));
  removeFolders(claudeDir, folders.filter(d => gone.some(f => f.startsWith(`${d}/`)))).forEach(say);
  // The manifest is the last one.
  for (const s of staged) if (s !== ahead && !moved.includes(s)) put(s);
  stopped = 'but your files and settings are in place, only plugins are missing: run ./install.sh again to finish';

  const notice = noticeNow(options.notice?.wants), addedTo = notice ? await setNotice(notice, options.notice, { isNew: manifest.version !== ownVersion, path: manifest.plannotator.path, save: async () => { await saveLater(); return backup; }, say }) : [];
  if (addedTo.length) say(`note: a line added to ${addedTo.map(short).join(' and ')} asks about a new version when a terminal opens`);
  else if (!terminal && notice?.asks) say(`note: to be asked about a new version when a terminal opens, add this line to ${notice.files.map(f => short(f.file)).join(' and ')}:\n  ${noticeLine(notice.files[0].file)}`);

  if (onScreen) progress = follow(wanted, isNew || isAgreed, live);
  // Time to read what is done.
  if (up) await sleep(700);
  // Recorded one by one, so that Ctrl-C loses none. What was there before is not this setup's to remove one day.
  const result = await installPlugins(wanted, name => {
    const now = claudePlugins(claudeDir), pin = pinOf(name);
    if (pin && now.source(name).onDisk?.ref === pin) record.pins.set(name, pin);
    if (was.enabled(name) === undefined && now.enabled(name)) {
      record.plugins.set(name, !was.installed(name) || manifest.plugins.get(name)?.added ? { added: true } : {});
    }
    if (!was.knows(name) && now.knows(name)) record.marketplaces = [...new Set([...record.marketplaces, name])];
    saveManifest();
  }), missing = linesOf(result, wanted);
  const hasBand = hidesBand && claudePlugins(claudeDir).enabled(BAND.plugin);
  if (hasBand) {
    await saveLater();
    record.band = true;
  }
  // The person can have hidden it while the plugins came.
  const hasHidden = hasBand && !hasBandFile();
  if (hasHidden) {
    record.files.set(BAND.file, hash(Buffer.from(BAND.text)));
    saveManifest();
    stage(`${claudeDir}/${BAND.file}`, BAND.text);
    put(staged[staged.length - 1]);
  }
  // Without network, it would only make the person wait.
  const plannotator = { reason: addsProgram && (result.down ? t('networkDown') : await installProgram()) };
  plannotator.state = plannotator.reason ? 'missing' : programState(onPath);
  if (addsProgram && !plannotator.reason) record.plannotator.added = true;
  // Only in the file that the question named. The record comes first: what stops here leaves no line without one.
  let isAdded = false;
  const shell = pathFile && plannotator.state === 'offPath' && startup();
  if (shell && shell.file === pathFile && !shell.isThere) {
    try {
      // The other line can have made the file, or ended its last line, just before.
      const { data, next, size } = shell, made = !data, other = readNotice().lines.find(l => l.file === pathFile);
      await saveLater();
      if (!made) await saveStartup(pathFile, () => backup, say);
      record.plannotator.path = { file: pathFile, size: size ?? other?.size, made: made || other?.made };
      saveManifest();
      replaceStartup(pathFile, data, next);
      isAdded = true;
    } catch { delete record.plannotator.path; }
  }
  progress?.close();
  stopped = '';
  // The plugins just installed can make some old hooks useless.
  settings = plan(claudeDir, { ourScript: ownScript, keeps, take, before: record.settings });
  const cleans = settings.changed;
  if (cleans) {
    // Settings made by this very install are not a state to go back to.
    if (hadSettings) { await saveLater(); announceBackup(); }
    save(theirsFile, theirsNow());
    settings.write();
    settings.said.forEach(say);
  }
  record.settings = settings.record;
  // Not without the program: they would call it for nothing. Those that are there follow the commit of the plugin.
  const isDue = !!record.plannotator.noSkills && !skipPlugins && settings.enabled(PLANNOTATOR) && !plannotator.reason && plannotator.state !== 'missing', hasSkills = [...record.files.keys()].some(isSkill);
  if (isDue || (hasSkills && !skipPlugins)) {
    const skills = await installSkills(record.files, isDue, saveLater);
    if (skills.reason) plannotator.noSkills = isDue && skills.reason;
    else {
      delete record.plannotator.noSkills;
      record.files = new Map([...[...record.files].filter(([f]) => !isSkill(f)), ...skills.files]);
      folders.push(...skills.folders.filter(d => !folders.includes(d)));
      folders.sort();
      save(theirsFile, theirsNow());
      skills.lines.forEach(say);
      sharing(skills.actions).forEach(say);
      for (const [name, files] of skills.differ) ready.differ.set(name, files);
      actions.push(...skills.actions);
      hasNewSkills = skills.actions.length > 0;
      if (isDue && !addsProgram) plannotator.skills = unitsOf(skills.actions, 'add').length;
      if (skills.left.length) plannotator.noSkills = `${skills.left.join(', ')} could run something without asking`;
    }
  }
  saveManifest();
  pruneBackups(path.basename(backup));

  if (plannotator.skills) console.log(`note: the plannotator plugin found its CLI here, so ${plannotator.skills} skills of plannotator are added`);
  if (plannotator.noSkills) console.log(`note: the plannotator plugin came without skills: ${plannotator.noSkills}`);
  // Without a terminal, the output stays as it was.
  const now = terminal && plannotator.state === 'offPath' && (isAdded || settings.enabled(PLANNOTATOR)) ? startup() : undefined;
  if (now?.isThere) plannotator.line = { file: short(now.file), isAdded };
  // The hooks of plannotator's plugin call its program. Its installer only runs when the person said so on a terminal.
  if (plannotator.line) console.log(`note: the plannotator plugin finds its CLI in a new terminal: ${plannotator.line.isAdded ? 'a line added to ' : ''}${plannotator.line.file} puts ~/.local/bin on your PATH`);
  else if (plannotator.state === 'offPath' && settings.enabled(PLANNOTATOR)) console.log(`note: the plannotator plugin does not find its CLI, since ~/.local/bin is not on your PATH. Add this line to the startup file of your shell, such as ~/.zshrc or ~/.bashrc:\n  ${pathLine}`);
  else if (plannotator.state === 'missing' && settings.enabled(PLANNOTATOR)) {
    console.log(`note: the plannotator plugin needs its CLI${plannotator.reason ? `, which could not be installed: ${plannotator.reason}` : ''}. ${process.platform === 'win32' ? 'In PowerShell, run' : 'Run'}: ${programCommand}`);
  }
  // herdr's revive mod wires its own Claude hooks when the herdr desktop app is here.
  if (revivesGrok) console.log("note: the hooks of herdr's revive mod are not added to this account: with Grok, its installer also writes in ~/.claude");
  else if (fs.existsSync(revive)) {
    await run(process.execPath, [revive, 'install', '--no-shell']).catch(() => console.log('warn: revive hooks not installed'));
  }
  console.log('note: ./install.sh --restore undoes the last change, ./install.sh --uninstall removes this setup');
  console.log(`version: ${ownVersion}`);
  if (!onScreen) for (const l of missing) console.log(l);
  if (missing.length && !onScreen) console.log('Everything else is installed. Run ./install.sh again to try these once more.');
  if (updating) sayOthers();
  console.log('done: restart running Claude Code sessions');
  if (account) {
    const command = `claude-${account}`;
    if (!updating || newCommands.some(c => c.verb === 'add')) {
      console.log(`The account ${account} is ready:\n  command  ${command}\n  folder   ${claudeDir}\n  login    ${signedIn ? 'as before' : `the first ${command} asks you to sign in`}\n  update   git pull && ./install.sh`);
    }
    if (!onPath && !plannotator.line) {
      if (starter) console.log('note: ~/.local/bin is not on your PATH');
      else console.log(`note: ~/.local/bin is not on your PATH. To have the command, add this line to the startup file of your shell, such as ~/.zshrc or ~/.bashrc:\n  alias ${command}='"$HOME/.local/bin/${command}"'`);
      if (process.platform === 'win32') console.log(`In PowerShell, add this one to the file that $PROFILE names:\n  function ${command} { & "$HOME\\.local\\bin\\${command}.cmd" @args }`);
    }
  }
  if (onScreen) {
    if (up) await sleep(900);
    closeStage();
    const all = { ready, result, notes: takeNotes(), run: whole, lines: linesFor(addedTo) }, changed = changing || cleans || hasNewSkills || hasHidden, isOn = name => settings.enabled(`${name}@${name}`);
    const isMissing = isOn('plannotator') && plannotator.state !== 'ready', program = { ...plannotator, isAdded: addsProgram && !plannotator.reason,
      command: isMissing && !plannotator.line && (plannotator.state === 'offPath' ? pathLine : programCommand) };
    if (!isNew) updated({ ...all, program, changed: changed || isAgreed || progress.installed() > 0, canUndo: changed, isAnswered: !!options.notice });
    else {
      const ours = ready.settings, keepsLanguage = ours.theirLanguage && !ours.updated.some(s => s.startsWith('language='));
      theEnd({ ...all, seconds: Math.round(progress.past()), installed: progress.installed(), folder: short(claudeDir), backup: short(backup), command: account ? `claude-${account}` : forShell(`${variable}claude`),
        signIn: account && !signedIn, lang: ready.lang, caveman: isOn('caveman') && runsShellHooks(), program,
        kept: [...(fs.existsSync(`${claudeDir}/CLAUDE.md`) ? ['CLAUDE.md'] : []), ...ready.differ.keys(), ...ours.differ, ...(keepsLanguage ? ['language'] : [])] });
    }
  }
  explainWaiting(wanted.waiting);
  return missing.length ? 1 : 0;
}
function explainWaiting(waiting) {
  if (waiting.length && !has('git')) throw new Action(`install git (${gitCommand}), ${again}. Claude Code gets these plugins with it, so they were not installed or updated: ${waiting.join(', ')}. Everything else is installed`);
  if (waiting.length) throw new Action(`update Claude Code, for example with claude update, then run ./install.sh again. This one is ${version.join('.')}, and these plugins need ${PINS_SINCE.join('.')} or newer, so they were not installed or updated: ${waiting.join(', ')}. Everything else is installed`);
}

try {
  process.exitCode = await main();
  leaveScreen();
} catch (e) {
  // Ctrl-C during the search for a program looks like a missing program: let the signal be handled first.
  await breathe(); await breathe();
  leaveScreen();
  sayStopped();
  if (['EACCES', 'EPERM'].includes(e.code) && e.path) try { refuseOthers(claudeDir, e.path); } catch (action) { e = action; }
  if (e instanceof Action) console.log(`ACTION: ${e.message.replace('./install.sh again', `${command} again`)}`);
  else if (e instanceof Cancelled) stoppedAt({});
  else console.error(e.code ? e.message : e);
  process.exitCode = e instanceof Action ? 2 : e instanceof Cancelled ? 130 : 1;
}
