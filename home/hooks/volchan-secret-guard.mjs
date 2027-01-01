// Asks the person before a `git commit` of Claude that would hold a key (PreToolUse; its word, bash or powershell, tells the syntax).
// "ask", not "deny": in every permission mode only a person can say yes, and where none can, Claude Code refuses. It reads the command
// and never runs it, writes nothing, and on any failure the commit goes on, in silence.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { textFor } from './volchan-new-version-notice.mjs';

// Only formats with a fixed start that their issuer publishes. Not the keys of Google (AIza): those of Firebase are made to be public.
const KEYS = Object.entries({
  '': '-----BEGIN (?:[A-Z0-9]+ ){0,2}PRIVATE KEY(?: BLOCK)?-----',
  GitHub: String.raw`\b(?:gh[pousr]|github_pat)_\w{30}`,
  GitLab: String.raw`\bgl(?:pat|oas|dt|rtr?|ptt|agent|soat)-[\w-]{20}`,
  AWS: String.raw`\bA[KS]IA[A-Z0-9]{16}\b`,
  Anthropic: String.raw`\bsk-ant-[a-z]+\d*-[\w-]{20}`,
  OpenAI: String.raw`\bsk-(?:proj|svcacct|admin)-[\w-]{20}`,
  Stripe: String.raw`\b(?:[rs]k|sk_org)_live_\w{16}`,
  Slack: String.raw`\b(?:xox[bpe]|xapp)-\d[\w-]{16}`,
  npm: String.raw`\bnpm_[A-Za-z0-9]{36}`,
  PyPI: String.raw`\bpypi-[\w-]{85}`,
  'Hugging Face': String.raw`\bhf_(?:oauth_)?[A-Za-z0-9]{30}`,
});
const ANY = new RegExp(KEYS.map(([, format]) => `(${format})`).join('|'), 'g');
// What documentation writes for a key: ghp_xxxxxxxx, and the examples of AWS.
const FAKE = /(\w)\1{7}|EXAMPLE$/;
const SHOWN = 10, MAX_FILE = 10e6, MAX_DIFF = 64e6;
// The name of a file can hold a key too, also right after a letter or a _.
const NAMED = new RegExp(`(?:${ANY.source.replaceAll('\\b', '')})[\\w-]*`, 'g');
const list = (found, name, more) => [...found.slice(0, SHOWN).map(({ at, kind }) => `- ${at.replace(NAMED, '...')} (${name(kind)})`), ...(found.length > SHOWN ? [`- ${more(found.length - SHOWN)}`] : [])].join('\n');
const TEXTS = {
  en: found => `This commit would hold what looks like a secret:\n${list(found, kind => (kind ? `${kind} key` : 'private key'), n => `and ${n} more`)}\nSay yes only for a false alarm. If not, take the secret out of the commit first.`,
  fr: found => `Ce commit contiendrait ce qui ressemble à un secret :\n${list(found, kind => (kind ? `clé ${kind}` : 'clé privée'), n => `et ${n} de plus`)}\nN'accepte que pour une fausse alerte. Sinon, retire d'abord le secret du commit.`,
};

// The simple commands of a line, as lists of words, and the brackets of its subshells: near to what the shell does, not all of it.
function* commandsOf(text, inPowerShell, vars) {
  const esc = inPowerShell ? '`' : '\\\\', sub = String.raw`\$\((?:[^()]|\([^()]*\))*\)`, tick = inPowerShell ? '' : '`', brace = inPowerShell ? '{}' : '';
  const token = new RegExp([
    `'(?<raw>[^']*)'`, `"(?<text>(?:${esc}[^]|${sub}|\\$(?!\\()|[^"$${esc}])*)"`, `(?<skip>${esc}\\r?\\n)`, `${esc}(?<char>[^])`, `(?<sub>${sub}${tick && '|`[^`]*`'})`, String.raw`(?<name>\$\{?(?:env:)?\w+\}?)`,
    String.raw`(?<to>(?:&|\d*)[<>]+[&|]?[ \t]*)`, String.raw`(?<note>(?<![^\s;|&()])#.*)`, `(?<end>[;|&\\n]+|[()${brace}])`, String.raw`(?<space>[^\S\n]+)`, `(?<plain>[^\\s'"$;|&()<>${brace}${esc}${tick}]+|[^])`,
  ].join('|'), 'g');
  const filled = s => s.replace(/\$\{?(?:env:)?(\w+)\}?/g, (all, name) => vars[name] ?? all);
  const unescaped = s => s.replace(inPowerShell ? /`([^])/g : /\\([$`"\\])/g, '$1');
  // The text of a heredoc or a here-string is no command, and its quotes need no partner.
  const code = inPowerShell ? text.replace(/@(['"])[ \t]*\r?\n[^]*?\n\1@/g, "''") : text.replace(/(?<!<)<<-?[ \t]*(['"]?)\\?([\w.-]+)\1(.*)\n(?:[^]*?\n)??[ \t]*\2(?=\s*(?:[\n)]|$))/g, '$3');
  let words = [], word, isTarget = false;
  for (const { 0: all, groups: t } of `${code}\n`.matchAll(token)) {
    if (t.end ?? t.space ?? t.to) {
      if (word !== undefined && !isTarget) words.push(word);
      // What follows < or > is a file, not a word of the command.
      isTarget = t.to !== undefined || (isTarget && word === undefined && !t.end);
      word = undefined;
      if (!t.end) continue;
      if (words.length) yield words;
      if (/[()]/.test(all)) yield all;
      words = [];
    } else if (!t.note && !t.skip) word = (word ?? '') + (t.raw ?? (t.text !== undefined ? filled(unescaped(t.text)) : t.name ? filled(all) : t.char ?? all));
  }
}

// The options of a git command, and the paths after them.
function argsOf(words) {
  const has = new Set(), paths = [];
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (word === '--') { paths.push(...words.slice(i + 1)); break; }
    if (!/^-./.test(word)) paths.push(word);
    else if (word.startsWith('--')) {
      has.add(word.slice(2).split('=')[0]);
      if (/^--(message|file|author|date|template|cleanup|fixup|squash|trailer|reuse-message|reedit-message|pathspec-from-file)$/.test(word)) i++;
    } else {
      // -am "text", -m"text", -uno: after one of these letters comes its value, in the next word when nothing is left here.
      const [, flags, valued, value] = /^-([^mFCctuS]*)(.?)(.*)$/s.exec(word);
      for (const flag of flags + valued) has.add(flag);
      if (/[mFCct]/.test(valued) && !value) i++;
    }
  }
  return { has: (...names) => names.some(name => has.has(name)), paths };
}

const until = Date.now() + 4000;
// Started in node's folder: on Windows, a project could hold a program of that name. What a stopped git had already said still counts.
const git = (dir, ...args) => {
  const timeout = until - Date.now();
  return timeout < 1 ? '' : spawnSync('git', ['-C', dir, '-c', 'core.fsmonitor=false', '-c', 'core.quotePath=false', ...args], {
    cwd: path.dirname(process.execPath), encoding: 'utf8', input: '', timeout, maxBuffer: MAX_DIFF, windowsHide: true,
    // A partial clone fetches what it lacks, through programs that its settings name: git before 2.44 only obeys GIT_ALLOW_PROTOCOL.
    // GIT_DIFF_OPTS would win over -U0, and GIT_LITERAL_PATHSPECS makes :/ the name of a file.
    env: { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: 'none', GIT_DIFF_OPTS: '', GIT_LITERAL_PATHSPECS: '0' },
  }).stdout ?? '';
};
const kindOf = line => { for (const m of line.matchAll(ANY)) if (!FAKE.test(m[0])) return KEYS[m.slice(1).findIndex(Boolean)][0]; return null; };

// git cleans the files that it reads through programs that the settings name: none runs here.
function noFilters(repo) {
  const keys = git(...repo, 'config', '--name-only', '--list').split(/\r?\n/).filter(key => /^filter\.[^]*\.(clean|process)$/.test(key));
  // -c takes no name that holds a = or is not UTF-8: better no look than its program.
  if (/[=\uFFFD]/.test(keys)) throw new Error('unusable name');
  return keys.flatMap(key => ['clean', 'process', 'required'].flatMap(end => ['-c', `${key.replace(/\w+$/, end)}=`]));
}

// The added lines of a diff that hold a key. What a merge brings is in the history already: there, a line is new when it is in no parent.
function addedKeys(at, staged, ...paths) {
  const repo = staged ? at : [...at, ...noFilters(at)], options = staged ? ['--cached'] : [];
  // Not `git diff`: that one follows the settings of the person and can write the index.
  const scan = base => {
    const found = [];
    let file, line;
    for (const text of git(...repo, 'diff-index', '-p', '-U0', '-M100%', '--diff-filter=d', '--no-ext-diff', '--no-textconv', '--ignore-submodules=all', ...options, base, '--', ...paths).split('\n')) {
      // In a hunk, each line starts with a sign: a header cannot be the text of a file.
      if (text.startsWith('diff --git ')) line = undefined;
      else if (line === undefined && text.startsWith('+++ ')) file = text.slice(4).replace(/\t$/, '').replace(/^("?)b\//, '$1');
      else if (text.startsWith('@@ ')) line = Number(/\+(\d+)/.exec(text)[1]);
      else if (line !== undefined && text[0] === '+') {
        const kind = kindOf(text);
        if (kind !== null) found.push({ at: `${file}:${line}`, kind });
        line++;
      }
    }
    return found;
  };
  const id = name => git(...repo, 'rev-parse', '-q', '--verify', name).trim();
  // Before the first commit, all is new.
  const found = scan(id('HEAD') || git(...repo, 'hash-object', '-t', 'tree', '--stdin').trim()), merged = found.length && id('MERGE_HEAD');
  const isNew = merged && new Set(scan(merged).map(({ at }) => at));
  return merged ? found.filter(({ at }) => isNew.has(at)) : found;
}

// The files that git does not know yet hold only new lines.
function untrackedKeys({ repo, paths, force }, among) {
  const names = (at, those) => git(...at, 'ls-files', '-z', '-o', '--full-name', ...(force ? [] : ['--exclude-standard']), '--', ...those).split('\0').filter(Boolean);
  let files = names(repo, paths);
  if (files.length && among) { const committed = new Set(names(...among)); files = files.filter(f => committed.has(f)); }
  const root = files.length && git(...repo, 'rev-parse', '--show-toplevel').replace(/\r?\n$/, '');
  return files.flatMap(name => {
    const file = path.join(root, name), stat = Date.now() < until && fs.lstatSync(file, { throwIfNoEntry: false });
    if (!stat || !stat.isFile() || stat.size > MAX_FILE) return [];
    const data = fs.readFileSync(file);
    // As git does: a zero near the start is a binary file.
    if (data.subarray(0, 8000).includes(0)) return [];
    const shown = /[\p{Cc}"\\]/u.test(name) ? JSON.stringify(name) : name;
    return data.toString().split('\n').flatMap((text, i) => { const kind = kindOf(text); return kind === null ? [] : [{ at: `${shown}:${i + 1}`, kind }]; });
  });
}

// Before its paths, a command that replaces what was staged, for sure: by the file on the disk, or by that of HEAD.
const REPLACES = /^git (add( -A| --all| -u)?|restore --staged|reset( -q)?( HEAD)?)( --)?$/;

function* keysOf(command, cwd, inPowerShell) {
  const vars = Object.assign(Object.create(null), { HOME: os.homedir() }, process.env, { PWD: cwd }), before = [], added = [], replaced = [];
  let dir = cwd;
  const win = process.platform === 'win32', gitDir = repo => git(...repo, 'rev-parse', '--absolute-git-dir');
  // A folder that only running the command tells, or that it creates: the last known one is the best guess.
  const at = (from, to) => { const there = path.resolve(from, to.replace(/^~(?=[\\/]|$)/, os.homedir()).replace(win ? /^\/([a-z])(?=\/)/i : /$^/, '$1:')); return fs.existsSync(there) ? there : from; };
  for (const words of commandsOf(command, inPowerShell, vars)) {
    if (words === '(') before.push(dir);
    else if (words === ')') vars.PWD = dir = before.pop() ?? dir;
    else if (words.every(w => /^(export$|\w+=)/.test(w))) for (const w of words) { const [, name, value] = /^(\w+)=(.*)$/s.exec(w) ?? []; if (name) vars[name] = value; }
    // Windows sends the credentials of the person to the computer that such a path names, and nobody has accepted the command yet.
    else if (!win || !words.some(w => /^(--[\w-]+=)?[\\/]{2}/.test(w))) {
      const first = words.findIndex(w => !/^([{!]|if|then|else|do|while|time|command)$/.test(w));
      if (/^(cd|chdir|pushd|sl|set-location|push-location)$/i.test(words[first])) {
        vars.PWD = dir = at(dir, words.slice(first + 1).find(w => !w.startsWith('-')) ?? (words.length - first > 1 ? '.' : os.homedir()));
        continue;
      }
      // Also after env, timeout 5, xargs...
      let i = words.indexOf('git') + 1, repo = [dir];
      if (!i) continue;
      for (; words[i]?.startsWith('-'); i++) {
        if (words[i] === '-C') repo[0] = at(repo[0], words[++i] ?? '.');
        else if (/^--(git-dir|work-tree)/.test(words[i])) repo.push(words[i].includes('=') ? words[i] : `${words[i]}=${words[++i]}`);
        else if (/^(-c|--namespace|--config-env|--attr-source)$/.test(words[i])) i++;
      }
      const does = words[i];
      if (!/^(add|stage|commit|reset|restore)$/.test(does)) continue;
      const { has, paths } = argsOf(words.slice(i + 1));
      if (does !== 'commit') {
        const adds = /^(add|stage)$/.test(does), tracked = has('u', 'update'), whole = adds && !paths.length && (tracked || has('A', 'all'));
        if (adds && (whole || paths.length)) added.push({ repo, paths: whole ? [':/'] : paths, tracked, force: has('f', 'force') });
        const files = paths[0] === 'HEAD' ? paths.slice(1) : paths, start = [words[0], ...words.slice(i, words.length - files.length)].join(' ');
        // One name that is no file, and git can refuse them all.
        if (REPLACES.test(start) && (whole || (files.length && files.every(p => fs.existsSync(path.resolve(repo[0], p)))))) replaced.push({ repo, paths: whole ? [':(exclude,top)'] : files.map(p => `:(exclude,literal)${p}`) });
        continue;
      }
      const all = has('a', 'all'), some = paths.length > 0 && !has('i', 'include'), same = a => String(a.repo) === String(repo), here = added.filter(a => same(a) || gitDir(a.repo) === gitDir(repo));
      if (all) yield* addedKeys(repo, false);
      else if (some) yield* addedKeys(repo, false, ...paths);
      else {
        // What is added again or unstaged just before the commit does not count as it was staged.
        yield* addedKeys(repo, true, ':/', ...replaced.filter(same).flatMap(r => r.paths));
        if (paths.length) yield* addedKeys(repo, false, ...paths);
        for (const a of here) yield* addedKeys(a.repo, false, ...a.paths);
      }
      for (const a of here) if (!a.tracked) yield* untrackedKeys(a, some && [repo, paths]);
    }
  }
}

try {
  const { tool_input: { command }, cwd } = JSON.parse(fs.readFileSync(0, 'utf8'));
  if (/\bcommit\b/.test(command)) {
    const found = [...new Map([...keysOf(command, cwd, process.argv[2] === 'powershell')].map(f => [f.at, f])).values()];
    // By the path of the command: it tells the account, also when hooks/ is a link.
    const dir = path.dirname(path.dirname(process.argv[1]));
    if (found.length) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: textFor(dir, TEXTS)(found) } }));
  }
} catch {}
