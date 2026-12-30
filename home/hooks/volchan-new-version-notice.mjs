// When Claude Code starts (SessionStart, matcher startup), says that a newer version of this setup is published, and the command
// that updates this account. Starts the daily lookup, without waiting for it. systemMessage is shown to the person, not given to Claude. Silent otherwise, and on any failure.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { lookUpInBackground, newerVersion } from './volchan-new-version.mjs';

const GET = 'https://raw.githubusercontent.com/volchan/volchan-code/main/get';
const has = program => (process.env.PATH ?? '').split(path.delimiter).some(dir => dir && fs.existsSync(path.join(dir, program)));
const real = p => { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } };

// The variable of the terminal can name another account. The default one takes none: with one that names ~/.claude, Claude Code would
// use another login.
export function updateCommand(dir, { win = process.platform === 'win32', home = os.homedir(), wget = !has('curl') && has('wget') } = {}) {
  const other = real(dir) !== real(path.join(home, '.claude'));
  if (!win) return `${wget ? 'wget -qO-' : 'curl -fsSL'} ${GET}.sh | ${other ? `CLAUDE_CONFIG_DIR='${dir.replaceAll("'", "'\\''")}'` : 'env -u CLAUDE_CONFIG_DIR'} sh`;
  // PowerShell also ends a string at the curly quotes.
  return `$env:CLAUDE_CONFIG_DIR=${other ? `'${dir.replace(/['\u2018-\u201b]/g, '$&$&')}'` : '$null'}; irm ${GET}.ps1 | iex`;
}

// The one of these texts in the language of the status line.
export function textFor(dir, texts) {
  let lang = '';
  try { lang = fs.readFileSync(path.join(dir, 'statusline', 'lang'), 'utf8').trim(); } catch {}
  return Object.hasOwn(texts, lang) ? texts[lang] : texts.en;
}

const inPowerShell = process.platform === 'win32';
const TEXTS = {
  en: (v, command) => `Volchan code ${v.latest} is available (installed: ${v.installed}). To update, run this in ${inPowerShell ? 'PowerShell' : 'a terminal'}:\n${command}`,
  fr: (v, command) => `Volchan code ${v.latest} est disponible (version installée : ${v.installed}). Pour mettre à jour, lance dans ${inPowerShell ? 'PowerShell' : 'un terminal'} :\n${command}`,
};

try {
  if (pathToFileURL(fs.realpathSync(process.argv[1])).href === import.meta.url) {
    // Not on resume, clear or compact. Not either where nobody reads it: claude -p and the Agent SDK.
    const { source } = JSON.parse(fs.readFileSync(0, 'utf8'));
    // By the path of the command: it tells the account, also when hooks/ is a link.
    const dir = path.dirname(path.dirname(process.argv[1]));
    const isRead = source === 'startup' && !/^sdk-/.test(process.env.CLAUDE_CODE_ENTRYPOINT ?? '');
    if (isRead) lookUpInBackground(dir);
    const found = isRead && newerVersion(dir);
    if (found) {
      process.stdout.write(JSON.stringify({ systemMessage: textFor(dir, TEXTS)(found, updateCommand(dir)) }));
    }
  }
} catch {}
