// Self-check for the secret guard, in scratch repositories: node volchan-secret-guard.test.mjs. The keys are made up, and put together
// here so that no scanner finds one in this file.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'secret guard '))), home = path.join(root, 'home'), dir = path.join(root, 'claude');
const win = process.platform === 'win32', hook = path.join(dir, 'hooks', 'volchan-secret-guard.mjs');
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const env = { ...process.env, HOME: home, USERPROFILE: home, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(home, '.gitconfig') };
for (const name of Object.keys(env)) if (/^GIT_(?!CONFIG_)/.test(name)) delete env[name];
const git = (at, ...args) => { const r = spawnSync('git', ['-C', at, ...args], { encoding: 'utf8', env }); assert.equal(r.status, 0, `git ${args}: ${r.stderr}`); return r.stdout; };

const BODY = 'Zq7Xw2Lk9Rt4Vb6N', long = n => BODY.repeat(6).slice(0, n), glue = (...parts) => parts.join('');
const KEY = glue('gh', 'p_', long(36));
const ask = (command, { cwd, word = 'bash', more = {}, raw } = {}) => {
  const r = spawnSync(process.execPath, [hook, word], { encoding: 'utf8', input: raw ?? JSON.stringify({ tool_name: 'Bash', cwd, tool_input: { command } }), env: { ...env, ...more } });
  assert.deepEqual([r.status, r.stderr], [0, ''], 'silent, never an error');
  if (!r.stdout) return [];
  assert.ok(!r.stdout.includes(BODY.slice(0, 5)), 'no part of the value');
  const { hookSpecificOutput: { permissionDecision, permissionDecisionReason: text } } = JSON.parse(r.stdout);
  assert.equal(permissionDecision, 'ask');
  return text.split('\n').slice(1, -1).map(l => l.replace(/^- /, ''));
};
let count = 0;
const repo = (files = { 'a.txt': 'one\n' }) => {
  const at = path.join(root, `repo ${++count}`); fs.mkdirSync(at); git(at, 'init', '-q', '-b', 'main');
  for (const [name, text] of Object.entries(files)) put(path.join(at, name), text);
  if (Object.keys(files).length) { git(at, 'add', '-A'); git(at, 'commit', '-q', '-m', 'first'); }
  return at;
};
const files = at => fs.readdirSync(at, { recursive: true }).sort().map(f => { const file = path.join(at, f), s = fs.lstatSync(file); return [f, s.isFile() ? fs.readFileSync(file, 'base64') : s.mode]; });
// What the hook says, without any change in the folder. Then the command runs for real: a key is in a new commit just when the hook said so.
const commits = (at, command, expected, { cwd = at, real = true } = {}) => {
  const before = files(at);
  assert.deepEqual(ask(command, { cwd }).map(l => l.replace(' (GitHub key)', '')), expected, command);
  assert.deepEqual(files(at), before, `nothing changes: ${command}`);
  if (win || !real) return;
  const head = () => spawnSync('git', ['-C', at, 'rev-parse', '-q', '--verify', 'HEAD'], { encoding: 'utf8', env }).stdout.trim(), known = head();
  spawnSync('bash', ['-c', command], { cwd, env, stdio: 'ignore' }); assert.notEqual(head(), known, `it commits: ${command}`);
  assert.equal(git(at, 'log', '-p', '-m', 'HEAD', ...(known ? ['--not', known] : [])).split('\n').some(l => l.startsWith('+') && l.includes(KEY)), expected.length > 0, `as git says: ${command}`);
};

try {
  fs.mkdirSync(home); put(env.GIT_CONFIG_GLOBAL, '[user]\n\tname = x\n\temail = x@example.com\n[core]\n\tautocrlf = false\n[maintenance]\n\tauto = false\n[gc]\n\tauto = 0\n');
  for (const name of ['secret-guard', 'new-version', 'new-version-notice']) put(path.join(dir, 'hooks', `volchan-${name}.mjs`), fs.readFileSync(fileURLToPath(new URL(`volchan-${name}.mjs`, import.meta.url)), 'utf8'));

  // Each format, at its line, and no other text.
  let at = repo();
  const keys = [['private key', glue('-----BEGIN ', 'PRIVATE KEY-----')], ['private key', glue('x = "-----BEGIN RSA ', 'PRIVATE KEY-----\\n')], ['private key', glue('-----BEGIN PGP ', 'PRIVATE KEY BLOCK-----')], ['private key', glue('["-----BEGIN ', 'PRIVATE KEY-----", "MII"].join("\\n")')],
    ...['p', 'o', 'u', 's', 'r'].map(c => ['GitHub key', glue('gh', c, '_', long(36))]), ['GitHub key', glue('github', '_pat_', long(22), '_', long(59))], ['GitHub key', glue('gh', 's_1234_eyJ', long(40), '.', long(30))],
    ['GitLab key', glue('gl', 'pat-', long(20))], ['AWS key', glue('AK', 'IA', long(16).toUpperCase())], ['AWS key', glue('AS', 'IA', long(16).toUpperCase())], ['Anthropic key', glue('sk-', 'ant-api03-', long(90))],
    ['OpenAI key', glue('sk-', 'proj-', long(48))], ['Stripe key', glue('sk', '_live_', long(24))], ['Stripe key', glue('rk', '_live_', long(24))], ['Slack key', glue('xo', 'xb-123456789012-', long(24))], ['Slack key', glue('xa', 'pp-1-A1-', long(24))],
    ['npm key', glue('np', 'm_', long(36))], ['PyPI key', glue('py', 'pi-', long(90))], ['Hugging Face key', glue('h', 'f_', long(34))]];
  for (let i = 0; i < keys.length; i += 10) {
    const some = keys.slice(i, i + 10); put(path.join(at, 'keys.txt'), some.map(([, key]) => `KEY=${key}\n`).join('')); git(at, 'add', 'keys.txt');
    assert.deepEqual(ask('git commit -m x', { cwd: at }), some.map(([kind], n) => `keys.txt:${n + 1} (${kind})`));
  }
  put(path.join(at, 'keys.txt'), [glue('gh', 'p_your_token'), glue('x', KEY), glue('AK', 'IA'), glue('sk', '_test_', long(24)), glue('AI', 'za', long(35)), glue('-----BEGIN ', 'PUBLIC KEY-----'), glue('-----BEGIN ', 'CERTIFICATE-----'), long(60),
    glue('AK', 'IAIOSFODNN7EXAMPLE'), glue('gh', 'p_', 'x'.repeat(36))].join('\n')); git(at, 'add', 'keys.txt');
  assert.deepEqual(ask('git commit -m x', { cwd: at }), [], 'not one of these formats');

  // Only what the commit adds.
  at = repo({ 'a.txt': `one\n${KEY}\nthree\n`, 'sub/b.txt': 'b\n' });
  put(path.join(at, 'a.txt'), `zero\none\n${KEY}\nfour\n`); commits(at, 'git add a.txt && git commit -qm x', []);
  put(path.join(at, 'a.txt'), 'zero\n'); git(at, 'add', '-A'); commits(at, 'git commit -qm "takes it away"', []);
  put(path.join(at, 'a.txt'), `zero\nnew\n++ ${KEY}\n`); commits(at, 'git status && git add a.txt', [], { real: false });
  assert.deepEqual(ask(`echo commit git`, { cwd: at }), []);

  // What goes in the commit, in each way to make one.
  const dirty = (staged = '') => { at = repo({ 'a.txt': 'one\n', 'sub/b.txt': 'b\n' }); put(path.join(at, 'a.txt'), `one\ntwo\n${KEY}\n`); put(path.join(at, 'sub/b.txt'), 'b\nc\n'); git(at, 'add', 'sub/b.txt', ...(staged ? [staged] : [])); return at; };
  const heredoc = `-m "$(cat <<'EOF'\nA "test" (of it)\n\nEOF\n)"`, A = ['a.txt:3'];
  for (const [command, expected] of [
    ['git commit -qm x', []], ['git commit -qam x', A], ['git commit -qa -m x', A], ['git commit -q --all --message x', A], ['git commit -q --amend --no-edit', []], ['git commit -qa --amend --no-edit', A],
    ['git commit -q -m x a.txt', A], ['git commit -q -m x -- a.txt', A], ['git commit -q -m a.txt -- sub', []], ['git commit -q -m x -i a.txt', A], ['git commit -qm x sub/b.txt', []],
    ['git add a.txt && git commit -qm x', A], ['git add . && git commit -qm x', A], ['git add -A; git commit -qm x', A], ['git add -u\ngit commit -qm x', A], ['git add sub && git commit -qm x', []], ['git add "a.txt" && git commit -qm x -- sub', []],
    ['cd sub && git add .. && git commit -qm x', A], ['cd sub && git add . && git commit -qm x', []], ['cd sub && git add -A && git commit -qm x', A], ['git -C sub commit -qam x', A], ['git -C sub -C .. commit -qam x', A],
    [`git add a.txt && git commit -q ${heredoc}`, A], [`git commit -q ${heredoc} && git commit -qam y`, A], [`cat > c.txt <<EOF\ndon't && git commit\nEOF\ngit commit -qam x`, A],
    ['(cd sub && true) && git commit -qm x -- a.txt', A], ['if true; then git commit -qam x; fi', A], ['{ git commit -qam x; } 2>&1 | cat', A], ['git commit -qam x >/dev/null 2>&1', A], ['git commit -qm x 2> a.txt', []], ["# don't\ngit commit -qam x # it's fine", A],
    ['D=sub; cd "$D" && git commit -qam x', A], ['X=1 env git -c user.name=y commit -qam x', A], ['git commit -qm "x" \\\n  -- a.txt', A], ['git commit -qF - a.txt <<< "it\'s"', A], ['cd "$(git rev-parse --show-toplevel)" && git commit -qam x', A], ['git commit -qm \'a ` b\' && git commit -qam \'c ` d\'', A],
    [`git --git-dir=.git --work-tree=. commit -qam x`, A], ['git commit -qm one && git add a.txt && git commit -qm two', A],
  ]) { dirty(); commits(at, command, expected); }
  // bash 3.2 itself stumbles over this one.
  dirty(); commits(at, `git commit -q ${heredoc.replace('(of it)', "(isn't it")} && git commit -qam y`, A, { real: false });
  // The message from a heredoc on stdin, and a space that ends a line.
  for (const command of [`git commit -qa -F - <<'EOF'\nit's (one\nEOF`, 'git commit -qam x \ngit status', 'git add "$PWD/a.txt" && git commit -qm x', '(cd sub); git add "$PWD/a.txt"; git commit -qm x', 'cd sub && git add "$PWD/../a.txt" && git commit -qm x', 'git -C "$(git rev-parse --show-toplevel)" commit -qam x']) { dirty(); commits(at, command, A); }
  // Staged with the key, then taken out of the commit.
  for (const [out, expected] of [['git restore --staged a.txt', []], ['git reset -q a.txt', []], ['git reset HEAD -- a.txt', []], ['git restore --staged sub', A], ['git restore --staged a.txt none', A], ['echo git reset a.txt', A], ['git reset -q --soft HEAD', A], ['git rm -q a.txt', A], ['git restore a.txt', A], ['git reset -q a.txt; git add a.txt', A]]) { dirty('a.txt'); commits(at, `${out}; git commit -qm x`, expected); }
  // Staged with the key, then corrected and added again.
  for (const add of ['a.txt', '"$PWD/a.txt"', '.', '-A', '-u', '-- a.txt']) { dirty('a.txt'); commits(at, 'git commit -m x', A, { real: false }); put(path.join(at, 'a.txt'), 'one\nclean\n'); commits(at, `git add ${add} && git commit -qm x`, []); }
  // These can leave the staged key in the commit, though the file on the disk is clean.
  for (const command of ['git rm --cached a.txt', 'git add --refresh a.txt', "git add . ':!a.txt'", 'git add a.txt none', 'rm a.txt; git add --ignore-removal .', 'rm a.txt; git add --no-all .']) { dirty('a.txt'); put(path.join(at, 'a.txt'), 'one\nclean\n'); commits(at, `${command}; git commit -qm x`, A); }
  for (const command of ['git restore --staged --source=topic a.txt', 'git reset -q topic -- a.txt']) { dirty(); git(at, 'checkout', '-qb', 'topic'); git(at, 'commit', '-qam', 'key'); git(at, 'checkout', '-q', 'main'); put(path.join(at, 'a.txt'), `one\ntwo\n${KEY}\n`); git(at, 'add', 'a.txt'); commits(at, `${command}; git commit -qm x`, A); }
  // A * of the shell stops at the folder and at hidden files, that of git does not. And [id] can be the name of a folder.
  for (const command of ['git reset -q *.txt', 'git add *.txt']) { dirty(); put(path.join(at, 'sub/b.txt'), KEY); git(at, 'add', 'sub'); put(path.join(at, 'sub/b.txt'), 'clean\n'); put(path.join(at, 'a.txt'), 'two\n'); git(at, 'add', 'a.txt'); commits(at, `${command}; git commit -qm x --allow-empty`, ['sub/b.txt:1']); }
  at = repo({ '[id]/p.js': 'one\n' }); put(path.join(at, '[id]/p.js'), KEY); git(at, 'add', '-A'); put(path.join(at, '[id]/p.js'), 'clean\n'); commits(at, "git add '[id]/p.js' && git commit -qm x", []);
  dirty(); commits(at, 'git commit -qam x', A, { cwd: path.join(at, 'sub') });
  dirty(); assert.deepEqual(ask(`cd '${at}' && git commit -am x`, { cwd: root }), ['a.txt:3 (GitHub key)'], 'another folder');
  if (win) assert.deepEqual(ask(`cd '/${at[0].toLowerCase()}${at.slice(2).replaceAll('\\', '/')}' && git commit -am x`, { cwd: root }), ['a.txt:3 (GitHub key)'], 'a path of Git Bash');
  dirty(); assert.deepEqual(ask("git commit -am @'\nIt's \"x\"\n'@", { cwd: at, word: 'powershell' }), ['a.txt:3 (GitHub key)'], 'PowerShell');
  assert.deepEqual(ask(`Set-Location "${at}"; git commit -a -m "say \`"x\`" it's"`, { cwd: root, word: 'powershell' }), ['a.txt:3 (GitHub key)']);
  assert.deepEqual(ask('Set-Location $env:AT; git commit -am x', { cwd: root, word: 'powershell', more: { AT: at } }), ['a.txt:3 (GitHub key)']);
  assert.deepEqual(ask('git add a.txt; if ($?) { git commit -m x }', { cwd: at, word: 'powershell' }), ['a.txt:3 (GitHub key)']);
  // Windows would send the credentials of the person there.
  if (win) assert.deepEqual(ask(`git -C '${at.replace(/^(\w):/, '//localhost/$1$').replaceAll('\\', '/')}' commit -am x`, { cwd: root }), [], 'a network path');
  // What goes in another repository is not in this commit.
  const other = at; at = repo(); assert.deepEqual(ask(`git -C '${other}' add a.txt && git commit -m x`, { cwd: at }), []);
  assert.deepEqual(ask(`git -C '${other}' add a.txt && git -C '${path.join(other, 'sub')}' commit -m x`, { cwd: at }), ['a.txt:3 (GitHub key)'], 'two folders of one repository');

  // Files that git does not know yet.
  const untracked = () => { at = repo({ 'a.txt': 'one\n', '.gitignore': '.env\n' }); put(path.join(at, 'new/n.txt'), `\r\n${KEY}\r\n`); put(path.join(at, '.env'), KEY); put(path.join(at, 'bin'), `\0${KEY}`); put(path.join(at, 'a.txt'), 'two\n'); return at; };
  for (const [command, expected] of [['git add -A && git commit -qm x', ['new/n.txt:2']], ['git add new && git commit -qm x', ['new/n.txt:2']], ['cd new && git add . && git commit -qm x', ['new/n.txt:2']], ['git add -u && git commit -qm x', []], ['git add a.txt && git commit -qm x', []], ['git commit -qam x', []],
    ['git add -f .env && git commit -qm x', ['.env:1']], ['git add new && git commit -qm x -- a.txt', []], ['git add new && git commit -qm x -- new', ['new/n.txt:2']]]) { untracked(); commits(at, command, expected); }

  // Names that are not simple, in a commit and before it.
  const names = ['with space.txt', '-dash', 'é.txt', 'b', ...(win ? [] : ['new\nline', '"quote"', 'tab\there', 'back\\slash'])], shown = names.map(n => `${/[\n\t"\\]/.test(n) ? JSON.stringify(n) : n}:1`).sort();
  at = repo(); for (const name of names) put(path.join(at, name), KEY);
  assert.deepEqual(ask('git add -A && git commit -m x', { cwd: at }).map(l => l.replace(' (GitHub key)', '')).sort(), shown);
  git(at, 'add', '-A'); assert.deepEqual(ask('git commit -m x', { cwd: at }).map(l => l.replace(' (GitHub key)', '')).sort(), shown);

  at = repo(); put(path.join(at, `${KEY}.txt`), KEY); put(path.join(at, `old_${KEY}.txt`), KEY); git(at, 'add', '-A'); assert.deepEqual(ask('git commit -m x', { cwd: at }), ['....txt:1 (GitHub key)', 'old_....txt:1 (GitHub key)'], 'a key in a name');

  // Before the first commit.
  for (const command of ['git commit -qm x', 'git commit -qam x']) { at = repo({}); put(path.join(at, 'a.txt'), KEY); git(at, 'add', 'a.txt'); commits(at, command, ['a.txt:1']); }
  // Renamed, in a linked worktree, in a submodule.
  at = repo({ 'a.txt': KEY }); commits(at, 'git mv a.txt b.txt; git commit -qm x', []); at = repo({ 'a.txt': KEY }); git(at, 'mv', 'a.txt', 'b.txt'); commits(at, 'git commit -qm x', []);
  const tree = path.join(root, 'tree'); git(at, 'worktree', 'add', '-q', tree); put(path.join(tree, 't.txt'), KEY); commits(tree, 'git add t.txt && git commit -qm x', ['t.txt:1']);
  const parent = repo(); git(parent, '-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', at, 'sub'); commits(parent, 'git commit -qm sub', []);
  put(path.join(parent, 'sub', 's.txt'), KEY); git(path.join(parent, 'sub'), 'add', 's.txt'); commits(parent, 'git add -A; git commit -qm x --allow-empty', []); assert.deepEqual(ask('cd sub && git commit -m x', { cwd: parent }), ['s.txt:1 (GitHub key)']);

  // A merge: what the other branch brings is known, what the person adds while merging is not.
  at = repo(); git(at, 'checkout', '-q', '-b', 'other'); put(path.join(at, 'b.txt'), KEY); put(path.join(at, 'a.txt'), 'theirs\n'); git(at, 'add', '-A'); git(at, 'commit', '-qm', 'b'); git(at, 'checkout', '-q', 'main');
  put(path.join(at, 'a.txt'), 'mine\n'); git(at, 'commit', '-qam', 'mine'); spawnSync('git', ['-C', at, 'merge', 'other'], { env }); put(path.join(at, 'a.txt'), 'both\n'); git(at, 'add', 'a.txt');
  assert.deepEqual(ask('git commit -m merge', { cwd: at }), []); put(path.join(at, 'a.txt'), `both\n${KEY}\n`); assert.deepEqual(ask('git commit -am merge', { cwd: at }), ['a.txt:2 (GitHub key)']);

  // No program of the settings runs, and they do not change what is read.
  dirty('a.txt'); put(path.join(at, '.gitattributes'), '*.txt filter=f diff=d\n*.new filter=f\n'); put(path.join(at, 'x.new'), KEY);
  const ran = path.join(root, 'ran'), program = path.join(root, 'program.sh').replaceAll('\\', '/'); put(program, `#!/bin/sh\necho "$0 $*" >> '${ran.replaceAll('\\', '/')}'\ncat\n`); fs.chmodSync(program, 0o755);
  for (const [key, value] of Object.entries({ 'filter.f.clean': 0, 'filter.f.process': 0, 'filter.f.smudge': 0, 'filter.f.required': 'true', 'diff.external': 0, 'diff.d.command': 0, 'diff.d.textconv': 0, 'core.fsmonitor': 0, 'core.pager': 0, 'pager.diff-index': 0,
    'color.ui': 'always', 'diff.noprefix': 'true', 'diff.mnemonicPrefix': 'true', 'diff.relative': 'true', 'diff.context': '9', 'diff.interHunkContext': '9', 'core.quotePath': 'true' })) git(at, 'config', key, value || `"${program}"`);
  const said = (command, cwd) => ask(command, { cwd, more: { GIT_EXTERNAL_DIFF: program, GIT_DIFF_OPTS: '-u5', GIT_LITERAL_PATHSPECS: '1' } });
  fs.rmSync(ran, { force: true });
  for (const command of ['git commit -m x', 'git commit -am x', 'git add ../a.txt && git commit -m x']) assert.deepEqual(said(command, path.join(at, 'sub')), ['a.txt:3 (GitHub key)'], command);
  assert.deepEqual(said('git add -A && git commit -m x', at), ['a.txt:3 (GitHub key)', 'x.new:1 (GitHub key)']); assert.ok(!fs.existsSync(ran), 'a program ran');
  // Nor one of another repository, one with an odd name, or one that fetches what a partial clone lacks.
  const clean = repo(); for (const command of [`git --git-dir='${at}/.git' --work-tree='${at}' commit -am x`, `cd '${clean}' && git -C '${at}' add a.txt && git -C '${at}' commit -m x`]) assert.deepEqual(said(command, clean), ['a.txt:3 (GitHub key)'], command);
  for (const [name, expected] of [['f\u2028g', ['a.txt:3 (GitHub key)']], ['f=g', []], ...(win ? [] : [[Buffer.from('f\xff', 'latin1'), []]])]) {
    fs.appendFileSync(path.join(at, '.git/config'), Buffer.concat(['[filter "', name, `"]\n\tclean = "'${program}'"\n`].map(part => Buffer.from(part)))); put(path.join(at, '.gitattributes'), Buffer.concat(['*.txt filter=', name, '\n'].map(part => Buffer.from(part))));
    assert.deepEqual(said('git commit -am x', at), expected); assert.ok(!fs.existsSync(ran), `the filter ${name} ran`);
  }
  const from = repo(), partial = path.join(root, 'partial'); git(from, 'config', 'uploadpack.allowFilter', 'true'); git(root, 'clone', '-q', '--no-checkout', '--filter=blob:none', pathToFileURL(from).href, partial);
  git(partial, 'config', 'remote.origin.uploadpack', `"${program}"`); git(partial, 'read-tree', 'HEAD'); put(path.join(partial, 'a.txt'), 'two\n'); said('git commit -am x', partial); assert.ok(!fs.existsSync(ran), 'a fetch ran');

  git(path.join(parent, 'sub'), 'config', 'core.fsmonitor', `"${program}"`); put(path.join(parent, 'sub', 's.txt'), 'changed\n'); fs.rmSync(ran, { force: true });
  ask('git commit -am x', { cwd: parent }); assert.ok(!fs.existsSync(ran), 'a program of a submodule ran');

  // A large change, and more places than it shows.
  at = repo(); put(path.join(at, 'big.txt'), `${'some text of a line that is not so short\n'.repeat(20000)}${`${KEY}\n`.repeat(12)}`); git(at, 'add', '-A');
  const big = ask('git commit -m x', { cwd: at }); assert.deepEqual([big.length, big[0], big[10]], [11, 'big.txt:20001 (GitHub key)', 'and 2 more']);

  // The language of the status line.
  put(path.join(dir, 'statusline', 'lang'), 'fr\n'); assert.equal(ask('git commit -m x', { cwd: at })[0], 'big.txt:20001 (clé GitHub)');

  // On any failure, the commit goes on.
  dirty('a.txt'); assert.equal(ask('git commit -m x', { cwd: at }).length, 1);
  for (const raw of ['', '{', 'null', '{}', '{"tool_input":{"command":7}}', '{"tool_input":{"command":"git commit"}}']) assert.deepEqual(ask('', { raw }), [], raw);
  for (const command of ['git commit -m "', 'git commit -C', 'git -C', 'git -C /nowhere commit', "git commit -m '$(", 'git commit -- ../../..', 'git commit <<EOF']) ask(command, { cwd: at });
  assert.deepEqual(ask('git commit -am x', { cwd: root }), [], 'no repository'); assert.deepEqual(ask('git commit -m x', { cwd: at, more: { PATH: path.join(root, 'none'), Path: path.join(root, 'none') } }), [], 'no git');
  put(path.join(at, '.git', 'index'), 'damaged'); assert.deepEqual(ask('git commit -m x', { cwd: at }), [], 'damaged index');
  console.log('secret guard ok');
} finally { fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }); }
