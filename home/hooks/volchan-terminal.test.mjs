// Self-check for the question when a terminal opens, in a false home, without the network: node volchan-terminal.test.mjs
// check.sh asks it in real shells.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

for (const name of ['VOLCHAN_CODE_NO_VERSION_CHECK', 'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC']) delete process.env[name];
const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "terminal o'k ")));
process.env.HOME = process.env.USERPROFILE = home;
const { isOwn, refresh, texts, updateFor } = await import('./volchan-terminal.mjs'), { DAY, savedFile } = await import('./volchan-new-version.mjs');

const now = 1_900_000_000, first = path.join(home, '.claude'), work = path.join(home, '.claude-work'), at = name => path.join(home, '.local', 'share', 'volchan-code', name);
const write = (file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data)); };
const account = (dir, version, { looked = now - 100, installed = '0.10.0', env } = {}) => {
  write(path.join(dir, 'volchan-code', 'manifest.json'), { version: installed });
  write(savedFile(dir), { captured_at: looked, version });
  write(path.join(dir, 'settings.json'), { env });
};
const due = () => { write(at('due'), '0 0\n'); refresh(now); return fs.readFileSync(at('due'), 'utf8').split(' ').map(Number); };

try {
  // Without the file of the installer, nothing is made.
  write(at('terminal.json'), { accounts: [first, work] });
  account(first, '0.11.0'); account(work, '0.10.0');
  refresh(now);
  assert(!fs.existsSync(at('due')));

  // When to look and when to ask.
  assert.deepEqual(due(), [now - 100 + DAY, now]);
  write(at('asked'), `${now - 5000}\n`);
  assert.deepEqual(due(), [now - 100 + DAY, now - 5000 + DAY], 'asked today');
  // A clock that was wrong does not stop it for ever.
  for (const asked of [now - DAY, now + 2 * DAY, 'x']) { write(at('asked'), `${asked}`); assert.equal(due()[1], now, `asked ${asked}`); }
  // The oldest lookup counts, and one from tomorrow does not.
  account(work, '0.10.0', { looked: now - 9000 });
  assert.equal(due()[0], now - 9000 + DAY);
  account(work, '0.10.0', { looked: now + 9 * DAY });
  assert.equal(due()[0], now - 100 + DAY);

  // Nothing to ask: up to date, a test version, a text that is no version, no setup any more, or turned off in the settings of the account.
  for (const version of ['0.10.0', '0.11.0-rc.1', '0.11.0$(id)', '0.11.0\x1b[31m', undefined, 11, ['0.11.0']]) { account(first, version); assert.equal(due()[1], 0, `published ${version}`); }
  account(first, '0.11.0', { installed: 'x' });
  assert.equal(due()[1], 0);
  for (const name of ['VOLCHAN_CODE_NO_VERSION_CHECK', 'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC']) { account(first, '0.11.0', { env: { [name]: '1' } }); assert.equal(due()[1], 0, name); }
  account(first, '0.11.0');
  for (const text of ['', '{', '[]', '{"accounts":"x"}', '{"accounts":[1,null]}']) { write(at('terminal.json'), text); assert.deepEqual(due(), [now + DAY, 0], text); }

  // The text, in the language of the status line.
  const one = [{ dir: first, installed: '0.10.0', latest: '0.11.0' }], two = [{ dir: first, installed: '0.10.0', latest: '0.11.0' }, { dir: work, installed: '0.9.0', latest: '0.9.1' }];
  assert.deepEqual(texts(one), { says: 'Volchan code v0.11.0 is available (you have v0.10.0).', asks: 'Update? [y/N]', notRun: 'Not run:', how: 'To update, run:' });
  assert.equal(texts(two).says, `Volchan code v0.11.0 is available (you have v0.10.0 in ~${path.sep}.claude, v0.9.0 in ~${path.sep}.claude-work).`);
  assert.equal(texts([{ ...two[0], latest: '0.9.0' }, { ...two[1], latest: '0.10.0' }]).says.slice(0, 21), 'Volchan code v0.10.0 ');
  write(path.join(first, 'statusline', 'lang'), 'fr\n');
  assert.deepEqual(texts(one), { says: 'Volchan code v0.11.0 est disponible (tu as la v0.10.0).', asks: 'Mettre à jour ? [o/N]', notRun: 'Pas lancé :', how: 'Pour mettre à jour, lance :' });
  // PowerShell gives the exit code of the installer only when told to.
  assert.match(updateFor(work, { win: true }), /\| iex; exit \$LASTEXITCODE$/);
  assert.match(updateFor(work, { win: false }), / sh$/);

  // The Claude dir of someone else does not count. On Windows, one out of the home does not.
  if (process.platform !== 'win32') {
    assert.deepEqual([first, path.join(home, 'gone')].map(dir => isOwn(dir)), [true, false]);
    if (process.getuid()) assert(!isOwn('/'));
  }
  const inWindows = { win: true, home: 'C:\\Users\\Me' };
  assert.deepEqual(['C:/Users/Me/.claude', 'c:\\users\\me\\x\\y', 'C:\\Users\\Me\\..x', 'C:\\Users\\Me', 'C:\\claude', 'C:\\Users\\Me\\..\\You\\.claude', 'D:\\claude'].map(dir => isOwn(dir, inWindows)), [true, true, true, false, false, false, false]);

  // Not on a terminal: it says nothing, and that does not count as asked.
  fs.rmSync(at('asked'));
  write(at('terminal.json'), { accounts: [first] });
  for (const mode of ['ask', 'tell', 'other']) {
    const { status, stdout, stderr } = spawnSync(process.execPath, [fileURLToPath(new URL('volchan-terminal.mjs', import.meta.url)), mode], { input: 'y\n', encoding: 'utf8' });
    assert.deepEqual([status, stdout, stderr, fs.existsSync(at('asked'))], [0, '', '', false], mode);
  }
  console.log('terminal ok');
} finally { fs.rmSync(home, { recursive: true, force: true }); }
