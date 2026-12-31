// Whether a newer version of this setup is published than the installed one, for the status line and the start message. In hooks/:
// a person who keeps their own statusline/ still gets the message. No network here: volchan-new-version-lookup.mjs asks GitHub.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const DAY = 86400;
// In the folder of the snapshots of the status line, and with captured_at: uninstall removes it, and what a killed run left.
export const savedFile = dir => path.join(dir, 'statusline-sessions', 'new-version.json');
export const readJson = (f, max = 1e6) => {
  // Reading a device or a pipe would not end.
  try { const stat = fs.statSync(f); return stat.isFile() && stat.size < max ? JSON.parse(fs.readFileSync(f, 'utf8')) : null; } catch { return null; }
};
export function replace(file, text) {
  const tmp = `${file}.${process.pid}.tmp`;
  try { fs.writeFileSync(tmp, text, { mode: 0o600 }); fs.renameSync(tmp, file); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
}
export const save = (dir, data) => replace(savedFile(dir), JSON.stringify(data));

// Of all the processes that see that something is due, only one takes it. take(): writes `file`, after which due() says no.
export function claim(file, due, take) {
  const lock = `${file}.tmp`;
  if (!due()) return false;
  try { fs.closeSync(fs.openSync(lock, 'wx', 0o600)); } catch {
    // Left by a killed process.
    if (Math.abs(Date.now() - fs.statSync(lock).mtimeMs) > 60000) fs.unlinkSync(lock);
    return false;
  }
  try {
    if (!due()) return false;
    take();
    return true;
  } finally { fs.unlinkSync(lock); }
}

// The version in the record of the installer: x.y.z, maybe with a test suffix or "+unreleased" (a clone). The record keeps the
// old name of this setup while a copy of it is in that folder.
export function installedVersion(dir) {
  const record = ['volchan-code', 'claude-setup'].map(name => readJson(path.join(dir, name, 'manifest.json'))).find(Boolean);
  return /^(\d+)\.(\d+)\.(\d+)(-[\w.-]+)?(\+unreleased)?$/.exec(record?.version);
}
export const PLAIN = /^(\d{1,5})\.(\d{1,5})\.(\d{1,5})$/;
// latest is never a test version: it comes after the test versions of the same numbers.
function comesAfter(latest, installed) {
  const at = [1, 2, 3].find(i => Number(latest[i]) !== Number(installed[i]));
  return at ? Number(latest[at]) > Number(installed[at]) : !!installed[4];
}

// Turned off for this setup, or for all of Claude Code: any value counts, as there.
export const isOff = (env = process.env) => !!(env.VOLCHAN_CODE_NO_VERSION_CHECK || env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC);

// One start a day, all sessions together, whether the lookup works or not. Only for the hook and the terminals: without them, nothing asks GitHub.
export function lookUpInBackground(dir, now = Math.floor(Date.now() / 1000)) {
  if (isOff() || !installedVersion(dir)) return;
  const file = savedFile(dir), due = () => !(Math.abs(now - readJson(file)?.captured_at) < DAY);
  if (!due()) return;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    if (!claim(file, due, () => save(dir, { captured_at: now, version: readJson(file)?.version }))) return;
    const script = fileURLToPath(new URL('volchan-new-version-lookup.mjs', import.meta.url));
    spawn(process.execPath, [script, dir], { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref();
  } catch {}
}

// { installed, latest } when a newer version is published, else null. Only reads what the last lookup saved. dir: the Claude dir.
export function newerVersion(dir) {
  const installed = !isOff() && installedVersion(dir);
  if (!installed) return null;
  const version = readJson(savedFile(dir))?.version, latest = typeof version === 'string' && PLAIN.exec(version);
  return latest && comesAfter(latest, installed) ? { installed: installed[0], latest: latest[0] } : null;
}
