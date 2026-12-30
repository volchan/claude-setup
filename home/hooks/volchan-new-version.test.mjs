// Self-check for the new version notice, without the real network: node volchan-new-version.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { newerVersion, savedFile } from './volchan-new-version.mjs';
import { lookUp } from './volchan-new-version-lookup.mjs';
import { updateCommand } from './volchan-new-version-notice.mjs';

for (const name of ['VOLCHAN_CODE_NO_VERSION_CHECK', 'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC', 'CLAUDE_CODE_ENTRYPOINT']) delete process.env[name];
const root = fs.mkdtempSync(path.join(os.tmpdir(), "new version o'k ")), dir = path.join(root, '.claude-work'), now = Math.floor(Date.now() / 1000);
const write = (file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data)); };
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const installed = version => write(path.join(dir, 'volchan-code', 'manifest.json'), { version });
const published = (version, captured_at = now) => write(savedFile(dir), { captured_at, version });
// The hooks as installed, with a lookup that only notes that it started.
const hooks = path.join(dir, 'hooks'), started = path.join(root, 'started');
fs.mkdirSync(hooks, { recursive: true });
for (const f of ['volchan-new-version.mjs', 'volchan-new-version-notice.mjs']) fs.copyFileSync(new URL(f, import.meta.url), path.join(hooks, f));
write(path.join(hooks, 'volchan-new-version-lookup.mjs'), `import fs from 'node:fs'; fs.appendFileSync(${JSON.stringify(started)}, process.argv[2] + '\\n');`);
// A script of the person with a shorter name never runs.
write(path.join(hooks, 'new-version.mjs'), `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(path.join(root, 'theirs'))}, '');`);
const notice = (input, env = {}) => {
  const r = spawnSync(process.execPath, [path.join(hooks, 'volchan-new-version-notice.mjs')], { input, encoding: 'utf8', env: { ...process.env, ...env } });
  assert.deepEqual([r.status, r.stderr], [0, ''], 'never an error');
  return r.stdout;
};
const startup = JSON.stringify({ source: 'startup' }), said = () => JSON.parse(notice(startup)).systemMessage;

try {
  // What is newer than what.
  published('0.10.0');
  for (const [version, newer] of [['0.9.0', true], ['0.9.0+unreleased', true], ['0.10.0-rc.1', true], ['0.10.0', false], ['0.10.0+unreleased', false], ['0.11.0', false],
    ['1.0.0-rc.1', false], ['unreleased', false], ['0.9.0\x1b[31m', false], [undefined, false], [9, false]]) {
    installed(version);
    assert.equal(!!newerVersion(dir), newer, `installed ${version}`);
  }
  // What was saved is not trusted.
  installed('0.9.0');
  for (const version of ['0.10.0-rc.1', 'v0.10.0', '0.10.0\nrm -rf ~', '999999.0.0', ['0.10.0'], 10, undefined]) {
    published(version);
    assert.equal(newerVersion(dir), null, `saved ${JSON.stringify(version)}`);
  }
  for (const text of ['', '{', 'null', '[]']) { write(savedFile(dir), text); assert.equal(newerVersion(dir), null); }

  published('0.10.0');
  assert.deepEqual(newerVersion(dir), { installed: '0.9.0', latest: '0.10.0' });
  // The record under the old name of this setup.
  fs.renameSync(path.join(dir, 'volchan-code'), path.join(dir, 'claude-setup'));
  assert.ok(newerVersion(dir));
  fs.renameSync(path.join(dir, 'claude-setup'), path.join(dir, 'volchan-code'));

  // The start message: at startup only, in the language of the status line.
  const win = process.platform === 'win32';
  assert.equal(said(), `Volchan code 0.10.0 is available (installed: 0.9.0). To update, run this in ${win ? 'PowerShell' : 'a terminal'}:\n${updateCommand(dir)}`);
  write(path.join(dir, 'statusline', 'lang'), 'fr\n');
  assert.match(said(), /^Volchan code 0\.10\.0 est disponible \(version installée : 0\.9\.0\)\. Pour mettre à jour, lance dans (PowerShell|un terminal) :\n/);
  for (const source of ['resume', 'clear', 'compact', 'fork', undefined]) assert.equal(notice(JSON.stringify({ source })), '', `source ${source}`);
  for (const input of ['', 'x', 'null']) assert.equal(notice(input), '');
  assert.equal(notice(startup, { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' }), '', 'nobody reads it');
  for (const name of ['VOLCHAN_CODE_NO_VERSION_CHECK', 'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC']) assert.equal(notice(startup, { [name]: '1' }), '', 'turned off');

  // The command updates this account, as the shell reads it.
  const home = path.join(root, 'home');
  assert.equal(updateCommand(path.join(home, '.claude'), { win: false, home, wget: false }), 'curl -fsSL https://raw.githubusercontent.com/volchan/volchan-code/main/get.sh | env -u CLAUDE_CONFIG_DIR sh');
  assert.equal(updateCommand(path.join(home, '.claude'), { win: false, home, wget: true }), 'wget -qO- https://raw.githubusercontent.com/volchan/volchan-code/main/get.sh | env -u CLAUDE_CONFIG_DIR sh');
  assert.equal(updateCommand(path.join(home, '.claude'), { win: true, home }), '$env:CLAUDE_CONFIG_DIR=$null; irm https://raw.githubusercontent.com/volchan/volchan-code/main/get.ps1 | iex');
  assert.equal(updateCommand("C:/Users/O'Neil/.claude-work", { win: true, home }),
    "$env:CLAUDE_CONFIG_DIR='C:/Users/O''Neil/.claude-work'; irm https://raw.githubusercontent.com/volchan/volchan-code/main/get.ps1 | iex");
  if (!win) {
    // By its path, never the curl of PATH: that one would install.
    const STUB = path.join(root, 'curl');
    write(STUB, "#!/bin/sh\necho 'printf %s \"stub:$CLAUDE_CONFIG_DIR\"'\n");
    fs.chmodSync(STUB, 0o755);
    // A folder with a space and a quote, and the default account from a terminal that names another one.
    for (const [account, reads] of [[dir, dir], [path.join(home, '.claude'), '']]) {
      const command = updateCommand(account, { home, wget: false }).replace(/^curl(?= )/, '"$STUB"');
      assert.ok(command.startsWith('"$STUB" ') && !/curl|wget/.test(command), command);
      assert.equal(spawnSync('/bin/sh', ['-c', command], { encoding: 'utf8', env: { STUB, PATH: '/usr/bin:/bin', CLAUDE_CONFIG_DIR: '/another' } }).stdout, `stub:${reads}`);
    }
  }

  // One start a day, also when the lookup fails, and the last version stays until the next answer.
  const starts = () => { try { return fs.readFileSync(started, 'utf8').split('\n').length - 1; } catch { return 0; } };
  const until = async n => { for (let i = 0; starts() < n; i++) { assert.ok(i < 200, 'started'); await new Promise(r => setTimeout(r, 50)); } };
  const { lookUpInBackground } = await import(pathToFileURL(path.join(hooks, 'volchan-new-version.mjs')).href);
  published('0.10.0', now - 86400);
  assert.ok(newerVersion(dir));
  assert.equal(read(savedFile(dir)).captured_at, now - 86400, 'the status line only reads');
  for (const name of ['VOLCHAN_CODE_NO_VERSION_CHECK', 'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC']) {
    process.env[name] = '0';
    lookUpInBackground(dir, now);
    assert.equal(newerVersion(dir), null);
    delete process.env[name];
  }
  assert.equal(read(savedFile(dir)).captured_at, now - 86400, 'turned off: no lookup');
  lookUpInBackground(dir, now);
  assert.deepEqual(read(savedFile(dir)), { captured_at: now, version: '0.10.0' }, 'the try is noted before the answer');
  await until(1);
  lookUpInBackground(dir, now + 3600);
  await new Promise(r => setTimeout(r, 500));
  assert.equal(starts(), 1);
  assert.equal(fs.readFileSync(started, 'utf8'), `${dir}\n`);
  fs.rmSync(savedFile(dir));
  assert.equal(notice(startup), '', 'nothing known yet: no message, and no wait');
  await until(2);
  assert.deepEqual(fs.readdirSync(path.dirname(savedFile(dir))), ['new-version.json'], 'no lock or temp file left');
  // Without the record, nothing is looked up.
  fs.rmSync(path.join(dir, 'volchan-code'), { recursive: true });
  fs.rmSync(savedFile(dir));
  lookUpInBackground(dir, now);
  assert.ok(!fs.existsSync(savedFile(dir)));

  // The answer of GitHub, from a server here: only the tag of a plain version, never followed.
  const asked = [];
  let answer;
  const server = http.createServer((request, response) => { asked.push([request.method, request.url, Object.keys(request.headers).sort()]); response.writeHead(...answer).end(); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = `http://127.0.0.1:${server.address().port}/releases/latest`, tag = 'https://github.com/volchan/volchan-code/releases/tag/';
  const gets = async (status, location) => { answer = [status, location === undefined ? {} : { location }]; return lookUp(address, http.request); };
  assert.equal(await gets(302, `${tag}v0.10.0`), '0.10.0');
  for (const [status, location] of [[302, `${tag}v0.10.0-rc.1`], [302, `${tag}v0.10.0/x`], [302, 'https://evil.test/volchan/volchan-code/releases/tag/v9.0.0'],
    [302, `${tag.replace('https', 'http')}v9.0.0`], [302, address], [302, undefined], [200, `${tag}v9.0.0`], [404, undefined], [500, undefined]]) {
    assert.equal(await gets(status, location), null, `${status} ${location}`);
  }
  assert.equal(asked.length, 10, 'one request each: no redirection is followed');
  assert.deepEqual(asked[0], ['HEAD', '/releases/latest', ['connection', 'host']], 'nothing about the person or the machine');
  await new Promise(resolve => server.close(resolve));
  assert.equal(await lookUp(address, http.request), null, 'offline');
  assert.equal(await lookUp('not an address'), null);
  assert.ok(!fs.existsSync(path.join(root, 'theirs')));
  console.log('new version ok');
} finally { fs.rmSync(root, { recursive: true, force: true }); }
