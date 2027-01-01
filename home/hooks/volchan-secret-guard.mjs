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
const ANY = new RegExp(KEYS.map(([, format]) => `(${format})`).join('|'));
const SHOWN = 10, MAX_FILE = 10e6, MAX_DIFF = 64e6;
// The name of a file can hold a key too.
const list = (found, name, more) => [...found.slice(0, SHOWN).map(({ at, kind }) => `- ${at.replace(new RegExp(`(?:${ANY.source})[\\w-]*`, 'g'), '...')} (${name(kind)})`), ...(found.length > SHOWN ? [`- ${more(found.length - SHOWN)}`] : [])].join('\n');
const TEXTS = {
  en: found => `This commit would hold what looks like a secret:\n${list(found, kind => (kind ? `${kind} key` : 'private key'), n => `and ${n} more`)}\nSay yes only for a false alarm. If not, take the secret out of the commit first.`,
  fr: found => `Ce commit contiendrait ce qui ressemble à un secret :\n${list(found, kind => (kind ? `clé ${kind}` : 'clé privée'), n => `et ${n} de plus`)}\nN'accepte que pour une fausse alerte. Sinon, retire d'abord le secret du commit.`,
};

// The simple commands of a line, as lists of words, and the brackets of its subshells: near to what the shell does, not all of it.
function* commandsOf(text, inPowerShell, vars) {
  const esc = inPowerShell ? '`' : '\\\\', sub = String.raw`\$\((?:[^()]|\([^()]*\))*\)`, tick = inPowerShell ? '' : '`';
  const token = new RegExp([
    `'(?<raw>[^']*)'`, `"(?<text>(?:${esc}[^]|${sub}|\\$(?!\\()|[^"$${esc}])*)"`, `(?<skip>${esc}\\r?\\n)`, `${esc}(?<char>[^])`, `(?<sub>${sub}${tick && '|`[^`]*`'})`, String.raw`(?<name>\$\{?(?:env:)?\w+\}?)`,
    String.raw`(?<to>(?:&|\d*)[<>]+[&|]?[ \t]*)`, String.raw`(?<note>(?<![^\s;|&()])#.*)`, String.raw`(?<end>[;|&\n]+|[()])`, String.raw`(?<space>\s+)`, `(?<plain>[^\\s'"$;|&()<>${esc}${tick}]+|[^])`,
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

// The options of `git add` or `git commit`, and the paths after them.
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
const git = (dir, ...args) => spawnSync('git', ['-C', dir, '-c', 'core.fsmonitor=false', '-c', 'core.quotePath=false', ...args], {
  cwd: path.dirname(process.execPath), env: { ...process.env, GIT_NO_LAZY_FETCH: '1' }, encoding: 'utf8', input: '', timeout: Math.max(1, until - Date.now()), maxBuffer: MAX_DIFF, windowsHide: true,
}).stdout ?? '';
const kindOf = line => { const m = ANY.exec(line); return m && KEYS[m.slice(1).findIndex(Boolean)][0]; };

// The added lines of a diff that hold a key. What a merge brings is in the history already: there, a line is new when it is in no parent.
function addedKeys(repo, options, ...paths) {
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

// git cleans the files that it reads through programs that the settings name: none runs here.
const noFilters = dir => [...new Set(git(dir, 'config', '--name-only', '--get-regexp', String.raw`^filter\..*\.(clean|process)$`).split(/\r?\n/).filter(Boolean).map(key => key.replace(/\.\w+$/, '')))]
  .flatMap(name => ['-c', `${name}.clean=`, '-c', `${name}.process=`, '-c', `${name}.required=false`]);

function* keysOf(command, cwd, inPowerShell) {
  const vars = Object.assign(Object.create(null), { HOME: os.homedir() }, process.env), before = [], added = [];
  let dir = cwd;
  const at = (from, to) => path.resolve(from, to.replace(/^~(?=[\\/]|$)/, os.homedir()).replace(process.platform === 'win32' ? /^\/([a-z])(?=\/)/i : /$^/, '$1:'));
  for (const words of commandsOf(command, inPowerShell, vars)) {
    if (words === '(') before.push(dir);
    else if (words === ')') dir = before.pop() ?? dir;
    else if (words.every(w => /^(export$|\w+=)/.test(w))) for (const w of words) { const [, name, value] = /^(\w+)=(.*)$/s.exec(w) ?? []; if (name) vars[name] = value; }
    else {
      const first = words.findIndex(w => !/^([{!]|if|then|else|do|while|time|command)$/.test(w));
      if (/^(cd|chdir|pushd|sl|set-location|push-location)$/i.test(words[first])) {
        const to = at(dir, words.slice(first + 1).find(w => !w.startsWith('-')) ?? (words.length - first > 1 ? '.' : os.homedir()));
        // A folder that only running the command tells, or that it creates: the last known one is the best guess.
        if (fs.existsSync(to)) dir = to;
        continue;
      }
      // Also after env, timeout 5, xargs...
      let i = words.indexOf('git') + 1, repo = [dir];
      if (!i) continue;
      for (; words[i]?.startsWith('-'); i++) {
        if (words[i] === '-C') repo[0] = at(repo[0], words[++i] ?? '.');
        else if (/^--(git-dir|work-tree)=/.test(words[i])) repo.push(words[i]);
        else if (/^--(git-dir|work-tree)$/.test(words[i])) repo.push(`${words[i]}=${words[++i]}`);
        else if (/^(-c|--namespace|--config-env|--attr-source)$/.test(words[i])) i++;
      }
      if (!/^(add|stage|commit)$/.test(words[i])) continue;
      const { has, paths } = argsOf(words.slice(i + 1));
      if (words[i] !== 'commit') {
        const tracked = has('u', 'update'), whole = !paths.length && (tracked || has('A', 'all'));
        if (!has('n', 'dry-run', 'N', 'intent-to-add', 'p', 'patch', 'i', 'interactive', 'e', 'edit') && (whole || paths.length)) added.push({ repo, paths: whole ? [':/'] : paths, tracked, force: has('f', 'force') });
        continue;
      }
      const all = has('a', 'all'), only = paths.length > 0 && !has('i', 'include'), files = [...repo, ...(all || paths.length || added.length ? noFilters(repo[0]) : [])];
      if (all) yield* addedKeys(files, []);
      else if (only) yield* addedKeys(files, [], ...paths);
      else {
        // What is added again just before the commit counts as it is now, not as it was staged.
        const again = added.filter(a => String(a.repo) === String(repo)).flatMap(a => a.paths).filter(p => !/^:(?!\/)/.test(p)).map(p => (p.startsWith(':/') ? `:(exclude,top)${p.slice(2)}` : `:(exclude)${p}`));
        yield* addedKeys(files, ['--cached'], ':/', ...again);
        if (paths.length) yield* addedKeys(files, [], ...paths);
        for (const a of added) yield* addedKeys([...a.repo, ...files.slice(repo.length)], [], ...a.paths);
      }
      for (const a of added) if (!a.tracked) yield* untrackedKeys(a, only && [repo, paths]);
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
