// Installs this setup in the person's Claude dir. install.sh finds the programs, then starts it:
// node install.mjs <claude dir> <claude program or ""> <" inside WSL" or ""> <1 on a terminal, or ""> [options]
// Exit codes: 0 done, 1 error, 2 the person must act (last line starts with "ACTION:").
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify, stripVTControlCharacters } from 'node:util';
import { createInterface } from 'node:readline';
import { Action, doctor, has, hasHerdr, herdr, marketplaces, plan, plugins, slash } from './merge.mjs';

const [claudeDir, claude, inside, terminal, ...options] = process.argv.slice(2);
const repo = slash(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const again = 'then run ./install.sh again';
const { R_OK, W_OK } = fs.constants;
const MINUTE = 60_000;

const can = (p, rights) => { try { fs.accessSync(p, rights); return true; } catch { return false; } };
const isLink = p => { try { return fs.lstatSync(p).isSymbolicLink(); } catch { return false; } };
const walk = (dir, at = '') => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? walk(`${dir}/${e.name}`, `${at}${e.name}/`) : e.isFile() && e.name !== '.DS_Store' ? [at + e.name] : []);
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
let stopped = '';
function cleanUp() {
  for (const { tmp } of staged) fs.rmSync(tmp, { force: true });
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
async function installPlugins() {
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
    if (!source) console.log(`plugin ${name}`);
  };
  const line = ([name, { reason }]) => `  ${name}: ${reason}`;

  for (const [name, source] of [...Object.entries(marketplaces), ...plugins.map(p => [p])]) {
    await attempt(name, source);
    const slow = [...failed.values()].filter(f => f.slow).length;
    if (worked ? slow === 2 : slow || failed.size === 3) {
      return ['not installed: the network looks down, so the marketplaces and plugins after these were not tried.', ...[...failed].map(line)];
    }
  }

  const noMarketplace = name => failed.has(name.split('@')[1]);
  const deadline = Date.now() + MINUTE;
  for (const [name, { slow }] of [...failed]) {
    if (!slow && !noMarketplace(name) && Date.now() < deadline) await attempt(name, marketplaces[name]);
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

async function main() {
  let lang, onlyDoctor = false, skipPlugins = false;
  while (options.length) {
    const option = options.shift();
    if (option === '--doctor') onlyDoctor = true;
    else if (option === '--skip-plugins') skipPlugins = true;
    else if (option === '--lang' || option.startsWith('--lang=')) {
      lang = option === '--lang' ? options.shift() : option.slice('--lang='.length);
      if (!lang) { console.error('--lang needs a value: en or fr'); return 1; }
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
    else if (terminal) lang = await ask('Status line language [en/fr] (en): ');
    lang ||= 'en';
  }
  if (!['en', 'fr'].includes(lang)) { console.error('--lang must be en or fr'); return 1; }

  // Everything that could stop the install midway is checked before the first write.
  const now = new Date();
  const date = new Date(now - now.getTimezoneOffset() * MINUTE).toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
  const backup = `${claudeDir}/claude-setup/backups/${date}-${process.pid}`;
  mustBeWritable(`${backup}/settings.json`);
  fs.mkdirSync(claudeDir, { recursive: true });
  let settings = plan(claudeDir);
  const shipped = walk(`${repo}/home`).filter(f =>
    // herdr-showcase drives the macOS window capture: other systems do not get it.
    f.startsWith('skills/herdr-showcase/') ? process.platform === 'darwin' : f !== 'hooks/herdr-design-gate.sh' || hasHerdr);
  const changed = shipped.filter(f => {
    const mine = `${claudeDir}/${f}`;
    if (can(mine, R_OK) && fs.statSync(mine).isFile() && fs.readFileSync(mine).equals(fs.readFileSync(`${repo}/home/${f}`))) return false;
    mustBeWritable(mine);
    return true;
  });

  // Only what this repo ships is written, and what it replaces is saved first.
  stopped = 'your files are unchanged';
  settings.backup(backup);
  for (const f of changed) {
    await breathe();
    if (!fs.existsSync(`${claudeDir}/${f}`)) continue;
    fs.mkdirSync(path.dirname(`${backup}/${f}`), { recursive: true, mode: 0o700 });
    copy(`${claudeDir}/${f}`, `${backup}/${f}`);
  }
  const announceBackup = () => { if (fs.existsSync(backup)) console.log(`backup: the files this install replaces are in ${backup}`); };
  announceBackup();
  for (const f of changed) {
    await breathe();
    const source = `${repo}/home/${f}`, dest = target(`${claudeDir}/${f}`), tmp = `${dest}.claude-setup-tmp`;
    staged.push({ tmp, dest });
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.rmSync(tmp, { force: true });
    // The first copy gives the new file the rights of the one it replaces.
    if (fs.existsSync(dest)) copy(dest, tmp);
    fs.writeFileSync(tmp, fs.readFileSync(source), { mode: fs.statSync(source).mode & 0o777 });
  }
  await breathe();
  stopped = 'some files may be installed: run ./install.sh again to finish';
  settings.write();
  for (const { tmp, dest } of staged) fs.renameSync(tmp, dest);
  for (const f of ['hooks/herdr-design-gate.sh', 'statusline/statusline.sh'].filter(f => shipped.includes(f))) {
    fs.chmodSync(`${claudeDir}/${f}`, (fs.statSync(`${claudeDir}/${f}`).mode & 0o777) | (0o111 & ~process.umask()));
  }
  fs.writeFileSync(langFile, `${lang}\n`);
  stopped = '';

  const missing = skipPlugins ? [] : await installPlugins();
  // The plugins just installed can make some old hooks useless.
  settings = plan(claudeDir);
  if (settings.changed) {
    const announced = fs.existsSync(backup);
    settings.backup(backup);
    if (!announced) announceBackup();
    settings.write();
  }

  // plannotator's plugin hooks call its CLI: the person installs it, this script runs no third-party installer.
  if (!has('plannotator') && settings.enabled('plannotator@plannotator')) {
    console.log(`note: the plannotator plugin needs its CLI. ${process.platform === 'win32'
      ? 'In PowerShell, run: & ([scriptblock]::Create((irm https://plannotator.ai/install.ps1))) -Minimal'
      : 'Run: curl -fsSL https://plannotator.ai/install.sh | bash -s -- --minimal'}`);
  }
  // herdr's revive mod wires its own Claude hooks when the herdr desktop app is here.
  const revive = `${herdr}/mods/revive/revive.mjs`;
  if (fs.existsSync(revive)) {
    await run(process.execPath, [revive, 'install', '--no-shell']).catch(() => console.log('warn: revive hooks not installed'));
  }
  if (!has('rtk')) console.log('note: rtk not found, the rtk hook was skipped (https://github.com/rtk-ai/rtk)');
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
